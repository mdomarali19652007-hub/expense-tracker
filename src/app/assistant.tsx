import Ionicons from '@expo/vector-icons/Ionicons';
import { useSQLiteContext } from 'expo-sqlite';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnswerCardView } from '@/components/answer-card';
import { EntryCardView } from '@/components/entry-card';
import { PinPad } from '@/components/app-lock';
import { Backdrop } from '@/components/motion';
import { PrimaryButton } from '@/components/tx-form';
import { Card, Chip, IconButton, PressScale, T, tap } from '@/components/ui';
import { AiError, ask, MAX_TEXT, readyToSave, settleWaitingCards, type AiAction, type AiContext, type AiProgressStage, type AiUndo, type ChatMessage, type EntryCard, type PendingAiAction, type Photo } from '@/lib/ai-entry';
import { answerCard, matchesCard, type AnswerCard } from '@/lib/ai-answer';
import { recordAiActivity, type AiActivityInput, type AiActivityOperation } from '@/lib/ai-activity';
import { describePendingAction, findActionMatches, requiresOlderHistory, runAiReadAction } from '@/lib/ai-actions';
import { readAiKey } from '@/lib/ai-key';
import { biometricReady, biometricUnlock, readPin } from '@/lib/lock';
import { listAiMemories, saveSuggestedMemories } from '@/lib/ai-memory';
import { enqueueAiTask, listQueuedAiTasks, removeQueuedAiTask, type QueuedAiTask } from '@/lib/ai-queue';
import { categoryOf, expenseCategories, incomeCategories } from '@/lib/categories';
import { claimOnce } from '@/lib/claim-once';
import { consumeAiUndo, loadPendingAiUndos, saveAiEntryUndo, saveAiUndo } from '@/lib/ai-undo-journal';
import { aiUndoIsStillValid } from '@/lib/ai-undo-policy';
import { resolveLocalAiRequest } from '@/lib/ai-intent';
import { queuedTaskNeedsChatMessage, shouldQueueAiFailure } from '@/lib/ai-offline-policy';
import { categorizeFromRules, parseAutomationRules } from '@/lib/automation-rules';
import { chatNow, setChat, useChat } from '@/lib/chat';
import { currencyCode, currencyDecimals } from '@/lib/format';
import { getPhoto, PhotoError, recoverPhoto } from '@/lib/photo';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';
const EXAMPLES = ['Lunch 250 and a bus for 40', 'Got my salary, 45k', 'Netflix 1,100 every month'];
/** Answered on the phone, so they work with no key and no internet. */
const LOCAL_EXAMPLES = ['How much did I spend today?', 'Show my spending by category', 'What are my biggest expenses this month?'];

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const ACTION_ROUTES: Record<NonNullable<AiAction['screen']>, string> = {
  home: '/', activity: '/activity', budgets: '/budgets', insights: '/insights', accounts: '/accounts',
  goals: '/goals', reports: '/reports', recurring: '/recurring', settings: '/settings', categories: '/categories', update: '/update',
};

const SCREEN_LABELS: Record<string, string> = {
  '/': 'Home', '/activity': 'Activity', '/budgets': 'Budgets', '/insights': 'Insights',
  '/accounts': 'Accounts', '/goals': 'Goals', '/reports': 'Reports', '/recurring': 'Recurring',
  '/settings': 'Settings', '/categories': 'Categories',
};

/** A chat with the AI. It answers with a card of what it would add, and only the user's tap saves it. */
export default function Assistant() {
  const { colors } = useAppTheme();
  const routeParams = useLocalSearchParams<{ source?: string }>();
  const currentScreen = typeof routeParams.source === 'string' ? SCREEN_LABELS[routeParams.source] : undefined;
  const db = useSQLiteContext();
  const settings = useSettings();
  const { txs, recurringRules, accounts, budgets, monthlyBudget, rollover, goals, add, addRecurring, removeAndWait, removeAddedTransactions, restoreTransaction, saveLimits, setMonthlyBudget, saveGoal, deleteGoalIfUnchanged } = useStore();
  /** undefined while it's being read from the phone. */
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const messages = useChat();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [attaching, setAttaching] = useState(false);
  /** From opening the camera or picker until the photo is shrunk and ready to send. */
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<AiProgressStage | null>(null);
  const [queuedTasks, setQueuedTasks] = useState<QueuedAiTask[]>([]);
  const [error, setError] = useState<{ message: string; badKey: boolean } | null>(null);
  /** The last message needs the AI, and no key was set up when it was sent. */
  const [needsKey, setNeedsKey] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [authActionId, setAuthActionId] = useState<string | null>(null);
  const [authError, setAuthError] = useState('');
  const [authBioReady, setAuthBioReady] = useState(false);
  const [authBlocked, setAuthBlocked] = useState(false);
  const [needsPinSetup, setNeedsPinSetup] = useState(false);
  const [securityNotice, setSecurityNotice] = useState('');
  const pinFails = useRef(0);
  const pinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef<AbortController | null>(null);
  const retryingTaskId = useRef<string | null>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  /** Set when something was said, so opening a field on a card doesn't also jump to the end. */
  const follow = useRef(true);
  const typing = useRef(false);
  /** Cards being saved right now, so a double tap can't add them twice. */
  const saved = useRef(new Set<string>());
  const runningActions = useRef(new Set<string>());

  const refreshQueuedTasks = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      setQueuedTasks(await listQueuedAiTasks(db));
    } catch (queueError) {
      console.warn('Could not read encrypted AI task queue', queueError);
    }
  }, [db]);

  const logActivity = (event: AiActivityInput) => {
    if (Platform.OS === 'web') return;
    recordAiActivity(db, event)
      .then((savedEvent) => { if (!savedEvent) console.warn('AI activity log is full; clear old events to resume logging.'); })
      .catch((logError) => console.warn('Could not record AI activity', logError));
  };
  const logAction = (type: AiAction['type'], status: AiActivityInput['status'], provider: AiActivityInput['provider'] = 'Local') => {
    if (type === 'none' || type === 'navigate') return;
    logActivity({ category: 'action', operation: type as AiActivityOperation, status, provider });
  };

  useEffect(() => {
    let active = true;
    if (Platform.OS !== 'web') {
      listQueuedAiTasks(db)
        .then((tasks) => { if (active) setQueuedTasks(tasks); })
        .catch((queueError) => console.warn('Could not read encrypted AI task queue', queueError));
    }
    return () => { active = false; };
  }, [db]);

  useEffect(() => {
    let active = true;
    if (Platform.OS !== 'web') {
      loadPendingAiUndos(db)
        .then((saved) => {
          if (!active) return;
          const current = chatNow();
          const recovered = saved
            .filter((item) => !current.some((message) => message.id === item.id))
            .map((item): ChatMessage => {
              const undo = item.undo;
              if (undo.type === 'added_transactions') return {
                  id: item.id,
                  from: 'ai',
                  text: 'These approved transactions were saved on this device. You can still undo them if they have not changed.',
                  localOnly: true,
                  card: {
                    entries: undo.transactions.map(({ id: _id, ...tx }, index) => ({ tx, repeat: undo.repeats[index] })),
                    status: 'added',
                    ids: undo.transactions.map((tx) => tx.id),
                  },
                };
              return {
                  id: item.id,
                  from: 'ai',
                  text: 'This confirmed action was saved on this device. You can still undo it; Tally will refuse if its original result has changed.',
                  localOnly: true,
                  action: {
                    action: item.action!,
                    status: 'done',
                    undo: item.undo,
                    description: 'Review the original change before undoing it.',
                  },
              };
            });
          if (recovered.length) setChat([...current, ...recovered]);
        })
        .catch((journalError) => {
          if (active) setError({ message: journalError instanceof Error ? journalError.message : 'Could not load saved Undo actions.', badKey: false });
        });
    }
    return () => { active = false; };
  }, [db]);


  // Read again on every return, since the key is set up on another screen.
  useFocusEffect(
    useCallback(() => {
      readAiKey().then(setKey).catch(() => setKey(null));
    }, []),
  );
  useEffect(() => {
    recoverPhoto().then((p) => p && setPhoto(p)).catch(() => {});
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (typing.current) scroller.current?.scrollToEnd({ animated: true });
    });
    return () => {
      shown.remove();
      request.current?.abort();
      if (pinTimer.current) clearTimeout(pinTimer.current);
    };
  }, []);
  const setCard = (id: string, patch: Partial<EntryCard>) =>
    setChat(chatNow().map((m) => (m.id === id && m.from === 'ai' && m.card ? { ...m, card: { ...m.card, ...patch } } : m)));

  const setAction = (id: string, patch: Partial<PendingAiAction>) =>
    setChat(chatNow().map((m) => (m.id === id && m.from === 'ai' && m.action ? { ...m, action: { ...m.action, ...patch } } : m)));

  const applyAction = async (id: string, pending: PendingAiAction) => {
    if (pending.status !== 'waiting' || runningActions.current.has(id)) return;
    runningActions.current.add(id);
    try {
      const action = pending.action;

      if (pending.requiresHistoryPermission) {
        if (action.type === 'delete_transaction') {
          const matches = findActionMatches(action, context());
          if (!matches.length) {
            setAction(id, { status: 'dismissed', requiresHistoryPermission: false });
            setChat([...chatNow(), { id: newId(), from: 'ai', text: 'I could not find a matching transaction in your local history. Nothing was changed.', localOnly: true }]);
          } else if (matches.length > 1) {
            setAction(id, { status: 'dismissed', requiresHistoryPermission: false });
            setChat([...chatNow(), { id: newId(), from: 'ai', text: 'Which one? Tell me the exact name, amount or date so I don’t delete the wrong one.', answer: matchesCard(matches, new Date()), localOnly: true }]);
          } else {
            setAction(id, {
              requiresHistoryPermission: false,
              targetId: matches[0].id,
              description: describePendingAction(action, matches[0]),
            });
            setChat([...chatNow(), { id: newId(), from: 'ai', text: 'I found one matching transaction. Review the details in the card, then confirm separately to delete it.', localOnly: true }]);
          }
        } else {
          const ctx = context();
          const answer = answerCard(action, ctx) ?? undefined;
          logAction(action.type, 'completed', 'Local');
          setAction(id, { status: 'done', requiresHistoryPermission: false });
          setChat([...chatNow(), { id: newId(), from: 'ai', text: answer ? '' : runAiReadAction(action, ctx), answer, localOnly: true, localAction: action }]);
        }
        return;
      }

      let undo: AiUndo;
      if (action.type === 'set_monthly_budget' && action.amount !== null) {
        undo = { type: 'monthly_budget', previous: monthlyBudget };
        await setMonthlyBudget(action.amount);
      } else if (action.type === 'set_category_budget' && action.amount !== null && action.category) {
        undo = { type: 'category_budget', category: action.category, previous: budgets[action.category] ?? 0 };
        await saveLimits({ ...budgets, [action.category]: action.amount });
      } else if (action.type === 'create_goal' && action.amount !== null) {
        const deadline = action.deadline ? new Date(action.deadline + 'T12:00:00').toISOString() : undefined;
        const expected = {
          name: action.name,
          target: action.amount,
          saved: 0,
          icon: 'flag-outline',
          color: '#FFCF5C',
          deadline,
        };
        const goalId = await saveGoal({
          ...expected,
        });
        undo = { type: 'create_goal', goalId, expected };
      } else if (action.type === 'delete_transaction' && pending.targetId) {
        const target = txs.find((tx) => tx.id === pending.targetId);
        if (!target) throw new Error('That transaction is no longer available.');
        const relatedRules = recurringRules.filter((rule) => rule.sourceId === target.id);
        undo = { type: 'delete_transaction', tx: target, recurringRules: relatedRules };
        await removeAndWait(target.id);
      } else {
        throw new Error('This action is no longer valid. Please ask again.');
      }

      let durableUndo = Platform.OS === 'web';
      if (Platform.OS !== 'web') {
        try {
          await saveAiUndo(db, id, action, undo);
          durableUndo = true;
        } catch (journalError) {
          console.warn('Could not persist encrypted AI undo action', journalError);
        }
      }
      logAction(action.type, 'completed', 'Local');
      setAction(id, { status: 'done', undo, undone: false });
      const doneText = action.type === 'delete_transaction' ? 'Deleted the transaction.'
        : action.type === 'create_goal' ? 'Created your savings goal.'
          : action.type === 'set_category_budget' ? 'Updated the ' + categoryOf(action.category ?? '').label + ' limit.'
            : 'Updated your monthly budget.';
      setChat([...chatNow(), {
        id: newId(),
        from: 'ai',
        text: durableUndo ? doneText : doneText + ' Secure Undo could not be saved, so it is available only while this chat remains open.',
      }]);
    } catch (e) {
      logAction(pending.action.type, 'failed', 'Local');
      setChat([...chatNow(), { id: newId(), from: 'ai', text: e instanceof Error ? e.message : 'Could not complete that action.' }]);
    } finally {
      runningActions.current.delete(id);
    }
  };

  const completeSensitiveApproval = async () => {
    const id = authActionId;
    if (!id) return;
    const message = chatNow().find((item) => item.id === id && item.from === 'ai');
    setAuthActionId(null);
    setAuthError('');
    setAuthBlocked(false);
    pinFails.current = 0;
    if (!message || message.from !== 'ai' || !message.action) return;
    logAction('delete_transaction', 'approved', 'Local');
    await applyAction(id, message.action);
  };

  const verifySensitivePin = async (candidate: string) => {
    if (authBlocked) return;
    try {
      const storedPin = await readPin();
      if (storedPin && candidate === storedPin) {
        await completeSensitiveApproval();
        return;
      }
    } catch {
      setAuthError('Could not verify the saved PIN on this device.');
      return;
    }
    pinFails.current += 1;
    if (pinFails.current >= 5) {
      setAuthBlocked(true);
      setAuthError('Too many attempts. Wait 30 seconds before trying again.');
      pinTimer.current = setTimeout(() => {
        setAuthBlocked(false);
        setAuthError('');
        pinFails.current = 0;
        pinTimer.current = null;
      }, 30_000);
    } else {
      setAuthError('Incorrect PIN. ' + (5 - pinFails.current) + ' attempts left.');
    }
  };

  const verifySensitiveBiometric = async () => {
    if (!(await biometricUnlock())) {
      setAuthError('Biometric verification was not confirmed. Enter your Tally PIN instead.');
      return;
    }
    await completeSensitiveApproval();
  };

  const approveAction = async (id: string, pending: PendingAiAction) => {
    if (pending.action.type !== 'delete_transaction' || pending.requiresHistoryPermission) {
      if (!pending.requiresHistoryPermission) logAction(pending.action.type, 'approved', 'Local');
      await applyAction(id, pending);
      return;
    }

    if (Platform.OS === 'web') {
      setSecurityNotice('AI-requested deletion needs biometric verification or a Tally PIN. Use the Android or iOS app to complete it.');
      return;
    }

    let storedPin: string | null = null;
    try {
      storedPin = await readPin();
    } catch {
      setSecurityNotice('Tally could not access secure PIN storage. Nothing was deleted.');
      return;
    }
    if (!storedPin) {
      setNeedsPinSetup(true);
      setSecurityNotice('Set up a Tally PIN before deleting a transaction with AI. The deletion will still need a separate confirmation.');
      return;
    }

    setNeedsPinSetup(false);
    setSecurityNotice('');
    let biometricAvailable = false;
    if (settings.lockBiometric) {
      biometricAvailable = await biometricReady().catch(() => false);
      if (biometricAvailable && await biometricUnlock()) {
        logAction('delete_transaction', 'approved', 'Local');
        await applyAction(id, pending);
        return;
      }
    }
    setAuthBioReady(biometricAvailable);
    setAuthActionId(id);
    setAuthError('Enter your Tally PIN to continue.');
  };

  const undoAction = async (id: string, pending: PendingAiAction) => {
    if (pending.status !== 'done' || !pending.undo || pending.undone || runningActions.current.has(id)) return;
    runningActions.current.add(id);
    try {
      const undo = pending.undo;
      if (!aiUndoIsStillValid(pending.action, undo, { monthlyBudget, budgets, goals, transactions: txs })) {
        throw new Error('This action can no longer be safely undone because its result is missing or has changed. No newer financial data was overwritten.');
      }
      if (undo.type === 'monthly_budget') {
        await setMonthlyBudget(undo.previous);
      } else if (undo.type === 'category_budget') {
        await saveLimits({ ...budgets, [undo.category]: undo.previous });
      } else if (undo.type === 'create_goal') {
        await deleteGoalIfUnchanged(undo.goalId, undo.expected);
      } else if (undo.type === 'delete_transaction') {
        await restoreTransaction(undo.tx, undo.recurringRules);
      }
      if (Platform.OS !== 'web') await consumeAiUndo(db, id);
      const undoneOperation: AiActivityOperation = undo.type === 'monthly_budget' ? 'set_monthly_budget'
        : undo.type === 'category_budget' ? 'set_category_budget'
          : undo.type === 'create_goal' ? 'create_goal' : 'delete_transaction';
      logActivity({ category: 'action', operation: undoneOperation, status: 'undone', provider: 'Local' });
      setAction(id, { undone: true });
      setChat([...chatNow(), { id: newId(), from: 'ai', text: 'Undid that change.' }]);
    } catch (e) {
      setChat([...chatNow(), { id: newId(), from: 'ai', text: e instanceof Error ? e.message : 'Could not undo that change.' }]);
    } finally {
      runningActions.current.delete(id);
    }
  };

  const context = (): AiContext => {
    const lastAccount = (type: 'expense' | 'income') => txs.find((t) => t.type === type && t.accountId)?.accountId;
    return {
      categories: [...expenseCategories(), ...incomeCategories()],
      accounts,
      transactions: txs,
      budgets,
      monthlyBudget,
      rollover,
      goals,
      recurringRules,
      currency: currencyCode(),
      decimals: currencyDecimals(),
      defaultAccount: { expense: lastAccount('expense'), income: lastAccount('income') },
      now: new Date(),
      currentScreen,
      personalization: {
        tone: settings.aiTone,
        detail: settings.aiDetail,
        proactivity: settings.aiProactivity,
        customInstructions: settings.aiCustomInstructions,
      },
    };
  };

  /** Asks the AI to answer the last message. */
  const answer = async () => {
    if (key === undefined || request.current) return;
    const abort = new AbortController();
    request.current = abort;
    follow.current = true;
    setBusy(true);
    setProgress('preparing');
    setError(null);
    setNeedsKey(false);
    let requestProvider: 'Groq' | 'Local' = 'Groq';
    try {
      const requestText = [...chatNow()].reverse().find((message) => message.from === 'user')?.text ?? '';
      let ctx = { ...context(), requestText, memories: [] as string[] };
      const localResolution = resolveLocalAiRequest(chatNow(), ctx);
      if (!localResolution && !key) {
        setNeedsKey(true);
        return;
      }
      requestProvider = localResolution ? 'Local' : 'Groq';
      if (!localResolution && settings.aiMemoryEnabled && Platform.OS !== 'web') {
        try {
          ctx = { ...ctx, memories: (await listAiMemories(db)).slice(0, 12).map((item) => item.text) };
        } catch (memoryError) {
          console.warn('Could not load encrypted AI memory', memoryError);
        }
      }
      logActivity({ category: 'request', operation: 'assistant_request', status: 'started', provider: requestProvider });
      const reply = localResolution
        ? {
          text: localResolution.text,
          entries: [],
          memories: [],
          action: localResolution.action,
        }
        : await ask(chatNow(), ctx, key!, abort.signal, setProgress);
      if (abort.signal.aborted) return;
      logActivity({ category: 'request', operation: 'assistant_request', status: 'completed', provider: requestProvider });
      if (reply.entries.length) logActivity({ category: 'transaction', operation: 'transaction_entries', status: 'proposed', provider: requestProvider });
      logAction(reply.action.type, 'proposed', requestProvider);
      if (retryingTaskId.current && Platform.OS !== 'web') {
        await removeQueuedAiTask(db, retryingTaskId.current);
        retryingTaskId.current = null;
        await refreshQueuedTasks();
      }
      if (settings.aiMemoryEnabled && Platform.OS !== 'web' && reply.memories.length) {
        try {
          await saveSuggestedMemories(db, reply.memories);
        } catch (memoryError) {
          console.warn('Could not save encrypted AI memory', memoryError);
        }
      }

      if (reply.action.type === 'navigate' && reply.action.screen) {
        router.replace(ACTION_ROUTES[reply.action.screen] as never);
        return;
      }

      let replyText = reply.text;
      let pending: PendingAiAction | undefined;
      let answer: AnswerCard | undefined;
      let localOnly = !!localResolution;
      const olderHistoryRequired = requiresOlderHistory(reply.action, ctx.now);
      const isReadAction = ['monthly_summary', 'top_expenses', 'account_balance', 'budget_status', 'goal_status', 'find_transactions', 'recurring_insights', 'financial_forecast', 'daily_breakdown', 'category_breakdown', 'category_summary'].includes(reply.action.type);
      if (isReadAction) {
        localOnly = true;
        if (olderHistoryRequired) {
          pending = {
            action: reply.action,
            status: 'waiting',
            requiresHistoryPermission: true,
            description: 'This request needs to inspect older or all-time financial records. Allow Tally to search them locally? No transaction details will be sent to the AI provider.',
          };
        } else {
          answer = answerCard(reply.action, ctx) ?? undefined;
          // The card says it all; the AI's "let me check" above it is only noise.
          replyText = answer ? '' : [replyText, runAiReadAction(reply.action, ctx)].filter(Boolean).join('\n\n');
          logAction(reply.action.type, 'completed', 'Local');
        }
      } else if (['set_monthly_budget', 'set_category_budget', 'create_goal', 'delete_transaction'].includes(reply.action.type)) {
        if (reply.action.type === 'delete_transaction') {
          localOnly = true;
          pending = {
            action: reply.action,
            status: 'waiting',
            requiresHistoryPermission: true,
            description: 'To find the correct transaction, Tally needs to search your full local history first. Nothing will be deleted without a separate confirmation.',
          };
        } else {
          pending = { action: reply.action, status: 'waiting', description: describePendingAction(reply.action) };
        }
      }

      const { chat: before, entries } = settleWaitingCards(chatNow(), reply.entries, 'corrects' in reply && reply.corrects);
      setChat([
        ...before,
        { id: newId(), from: 'ai', text: replyText, answer, card: entries.length ? { entries, status: 'waiting', ids: [] } : undefined, action: pending, localOnly, ...(isReadAction ? { localAction: reply.action } : {}) },
      ]);
    } catch (e) {
      if (abort.signal.aborted) return;
      logActivity({ category: 'request', operation: 'assistant_request', status: 'failed', provider: requestProvider });
      const aiError = e instanceof AiError ? e : null;
      const failureMessage = aiError?.message ?? 'Something went wrong. Try again.';
      const lastUser = [...chatNow()].reverse().find((message) => message.from === 'user');
      const wasQueuedRetry = retryingTaskId.current !== null;
      retryingTaskId.current = null;
      if (lastUser && shouldQueueAiFailure({
        retryable: !!aiError?.retryable,
        native: Platform.OS !== 'web',
        retryingQueuedTask: wasQueuedRetry,
        text: lastUser.text,
        hasPhoto: !!lastUser.photo,
      })) {
        try {
          await enqueueAiTask(db, lastUser.text);
          await refreshQueuedTasks();
          setError({ message: failureMessage + ' Your text request is saved in the encrypted on-device queue. Retry it here when the service is available.', badKey: false });
        } catch (queueError) {
          console.warn('Could not save AI request to the local queue', queueError);
          setError({ message: failureMessage + ' Tally could not save this request locally, so please keep it and retry manually.', badKey: false });
        }
      } else {
        const photoNote = aiError?.retryable && lastUser?.photo
          ? ' Receipt photos are not copied into the retry queue; retry while the photo is still attached.'
          : '';
        setError({ message: (aiError?.message ?? 'Something went wrong. Try again.') + photoNote, badKey: aiError?.badKey ?? false });
      }
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(false);
        setProgress(null);
      }
    }
  };

  const retryQueued = (task: QueuedAiTask) => {
    if (!key || busy) return;
    const last = chatNow().at(-1);
    if (queuedTaskNeedsChatMessage(last, task.text)) {
      setChat([...chatNow(), { id: task.id, from: 'user', text: task.text }]);
    }
    retryingTaskId.current = task.id;
    setError(null);
    answer();
  };

  const discardQueued = async (id: string) => {
    try {
      await removeQueuedAiTask(db, id);
      await refreshQueuedTasks();
    } catch (queueError) {
      setError({ message: queueError instanceof Error ? queueError.message : 'Could not remove the queued request.', badKey: false });
    }
  };

  const send = () => {
    const said = text.trim();
    if ((!said && !photo) || busy || preparing || key === undefined) return;
    setChat([...chatNow(), { id: newId(), from: 'user', text: said, photo: photo ?? undefined }]);
    setText('');
    setPhoto(null);
    setAttaching(false);
    setPhotoError('');
    answer();
  };

  const stop = () => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setProgress(null);

  };

  const startNew = () => {
    stop();
    setChat([]);
    setError(null);
    setNeedsKey(false);
  };

  const attach = async (from: 'camera' | 'library') => {
    setAttaching(false);
    setPhotoError('');
    setPreparing(true);
    try {
      const picked = await getPhoto(from);
      if (picked) setPhoto(picked);
    } catch (e) {
      setPhotoError(e instanceof PhotoError ? e.message : 'Couldn’t open that photo. Try another one.');
    } finally {
      setPreparing(false);
    }
  };

  const approve = async (id: string, card: EntryCard) => {
    if (!claimOnce(saved.current, id)) return;
    const entries = card.entries.flatMap((e) => readyToSave(e, { categories: [...expenseCategories(), ...incomeCategories()], accounts }) ?? []);
    const automation = parseAutomationRules(settings.aiAutomationRules);
    const categories = [...expenseCategories(), ...incomeCategories()];
    const savedEntries = automation.valid
      ? entries.map((entry) => ({ ...entry, tx: categorizeFromRules(entry.tx, automation.rules, categories.filter((c) => c.kind === 'expense').map((c) => c.id)) }))
      : entries;
    const ids: string[] = [];
    let repeatFailed = false;
    for (const { tx, repeat } of savedEntries) {
      const txId = add(tx);
      ids.push(txId);
      if (repeat) {
        try {
          await addRecurring({ ...tx, id: txId }, repeat);
        } catch (recurringError) {
          console.warn('Could not schedule repeat', recurringError);
          repeatFailed = true;
        }
      }
    }
    if (Platform.OS !== 'web' && ids.length) {
      try {
        await saveAiEntryUndo(
          db,
          id,
          savedEntries.map(({ tx }, index) => ({ ...tx, id: ids[index] })),
          savedEntries.map(({ repeat }) => repeat),
        );
      } catch (journalError) {
        console.warn('Could not persist encrypted AI entry undo', journalError);
      }
    }
    setCard(id, { status: 'added', entries: savedEntries, ids });
    logActivity({ category: 'transaction', operation: 'transaction_entries', status: 'completed', provider: 'Local' });
    if (repeatFailed) {
      setChat([...chatNow(), { id: newId(), from: 'ai', text: 'The transaction was saved, but its recurring schedule could not be created. No repeat was scheduled.' }]);
    }
  };

  const undo = async (id: string, card: EntryCard) => {
    if (runningActions.current.has(id)) return;
    runningActions.current.add(id);
    try {
      const snapshots = card.ids.map((txId) => txs.find((tx) => tx.id === txId)).filter((tx): tx is NonNullable<typeof tx> => !!tx);
      if (snapshots.length !== card.ids.length || card.entries.length !== snapshots.length
        || !aiUndoIsStillValid(null, {
          type: 'added_transactions',
          transactions: snapshots,
          repeats: card.entries.map((entry) => entry.repeat),
        }, { monthlyBudget, budgets, goals, transactions: txs })) {
        throw new Error('At least one added transaction is missing or changed. Undo stopped without removing newer data.');
      }
      await removeAddedTransactions(snapshots);
      if (Platform.OS !== 'web') {
        try {
          await consumeAiUndo(db, id);
        } catch (journalError) {
          console.warn('Could not remove consumed AI entry undo record', journalError);
        }
      }
      saved.current.delete(id);
      setCard(id, { status: 'waiting', ids: [] });
      logActivity({ category: 'transaction', operation: 'transaction_entries', status: 'undone', provider: 'Local' });
    } catch (undoError) {
      setChat([...chatNow(), { id: newId(), from: 'ai', text: undoError instanceof Error ? undoError.message : 'Could not undo those transactions.' }]);
    } finally {
      runningActions.current.delete(id);
    }
  };

  const last = messages.at(-1);
  const unanswered = !busy && last?.from === 'user';
  const canSend = !preparing && (!!text.trim() || !!photo);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <Backdrop />
      <View style={styles.top}>
        <View style={styles.side}>
          <IconButton icon="close" label="Close" onPress={() => router.back()} />
        </View>
        <T variant="bodyStrong">AI chat</T>
        <View style={[styles.side, styles.sideEnd]}>
          {messages.length ? <IconButton icon="create-outline" label="New chat" onPress={startNew} /> : null}
          {key ? <IconButton icon="settings-outline" label="AI settings" onPress={() => router.push('/ai-setup')} /> : null}
        </View>
      </View>

      {key === undefined ? null : (
        // Android needs this too: edge-to-edge windows no longer shrink for the keyboard.
        <KeyboardAvoidingView behavior="padding" style={styles.fill}>
          <ScrollView
            ref={scroller}
            style={styles.fill}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              if (!follow.current) return;
              scroller.current?.scrollToEnd({ animated: true });
            }}
            onScrollBeginDrag={() => {
              follow.current = false;
            }}
            onTouchStart={() => {
              follow.current = false;
            }}>
            {securityNotice ? (
              <Card style={{ gap: 10, padding: 14 }}>
                <T variant="bodyStrong">Extra verification required</T>
                <T variant="body" color={colors.inkSoft}>{securityNotice}</T>
                {needsPinSetup ? <Chip label="Set up Tally PIN" on={false} onPress={() => router.push('/lock-setup')} /> : null}
              </Card>
            ) : null}
            {queuedTasks.length ? (
              <Card style={{ gap: 10, padding: 14 }}>
                <T variant="bodyStrong">Waiting for AI ({queuedTasks.length})</T>
                <T variant="caption" color={colors.inkSoft}>These text requests are encrypted on this device. Retry them manually when the free AI service or connection is available. Receipt photos are never stored here.</T>
                {queuedTasks.map((task) => (
                  <View key={task.id} style={{ gap: 7, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line }}>
                    <T variant="body">{task.text.length > 100 ? task.text.slice(0, 100) + '…' : task.text}</T>
                    <View style={styles.row}>
                      <Chip label="Retry" on={false} onPress={() => retryQueued(task)} />
                      <Chip label="Remove" on={false} onPress={() => discardQueued(task.id)} />
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}

            {messages.length ? null : (
              <View style={styles.hello}>
                <Avatar size={52} />
                <T variant="title" style={{ textAlign: 'center' }}>
                  {key ? 'What did your wallet do?' : 'Ask me about your money'}
                </T>
                <T variant="body" color={colors.inkSoft} style={{ textAlign: 'center' }}>
                  {key
                    ? 'Tell me what you spent, earned or moved, or send a photo of a receipt. Nothing is saved until you approve it.'
                    : 'I can answer these right now, even offline. Turn on the free AI to add things by typing or with a receipt photo.'}
                </T>
                <View style={styles.examples}>
                  {(key ? EXAMPLES : LOCAL_EXAMPLES).map((x) => (
                    <Chip key={x} label={x} on={false} onPress={() => setText(x)} />
                  ))}
                  {key ? null : <Chip label="Turn on AI" on onPress={() => router.push('/ai-setup')} />}
                </View>
              </View>
            )}
            {messages.map((m) =>
              m.from === 'user' ? (
                <Animated.View key={m.id} entering={FadeIn.duration(160)} style={styles.mine}>
                  {m.photo ? <PhotoView photo={m.photo} width={190} /> : null}
                  {m.text ? (
                    <View style={[styles.bubble, { backgroundColor: colors.ink }]}>
                      <T variant="body" color={colors.bg} selectable>{m.text}</T>
                    </View>
                  ) : null}
                </Animated.View>
              ) : (
                <Animated.View key={m.id} entering={FadeIn.duration(200)} style={styles.theirs}>
                  <Avatar size={28} />
                  <View style={styles.answer}>
                    {m.text ? (
                      <T variant="body" selectable accessibilityLiveRegion="polite" style={styles.answerText}>
                        {m.text}
                      </T>
                    ) : null}
                    {m.answer ? <AnswerCardView answer={m.answer} /> : null}
                    {m.card ? (
                      <EntryCardView
                        card={m.card}
                        onChange={(entries) => setCard(m.id, entries.length ? { entries } : { status: 'dismissed' })}
                        onApprove={() => {
                          if (!m.card) return;
                          logActivity({ category: 'transaction', operation: 'transaction_entries', status: 'approved', provider: 'Local' });
                          approve(m.id, m.card);
                        }}
                        onDismiss={() => {
                          logActivity({ category: 'transaction', operation: 'transaction_entries', status: 'dismissed', provider: 'Local' });
                          setCard(m.id, { status: 'dismissed' });
                        }}
                        onUndo={() => {
                          if (!m.card) return;
                          void undo(m.id, m.card);
                        }}
                      />
                    ) : null}
                    {m.action ? (
                      <AiActionCard
                        pending={m.action}
                        onApprove={() => approveAction(m.id, m.action!)}
                        onDismiss={() => {
                          logAction(m.action!.action.type, 'dismissed', 'Local');
                          setAction(m.id, { status: 'dismissed' });
                        }}
                        onUndo={() => undoAction(m.id, m.action!)}
                      />
                    ) : null}
                  </View>
                </Animated.View>
              ),
            )}
            {busy ? (
              <View style={styles.theirs} accessible accessibilityLabel="The AI is working" accessibilityLiveRegion="polite">
                <Avatar size={28} />
                <View style={styles.answer}>
                  <T variant="caption" color={colors.inkSoft}>
                    {progress === 'preparing' ? 'Preparing your request…' : progress === 'checking' ? 'Checking the answer…' : 'Sending your request…'}
                  </T>
                  <Typing />
                </View>
              </View>
            ) : null}
            {unanswered && needsKey ? (
              <View style={styles.theirs} accessibilityLiveRegion="polite">
                <Avatar size={28} />
                <View style={styles.answer}>
                  <T variant="body" style={styles.answerText}>
                    {key ? 'The AI is on. Ready when you are.' : 'I need the free AI for that one. It takes about a minute to set up, or you can add it by hand.'}
                  </T>
                  <View style={styles.row}>
                    {key ? <Chip label="Answer it now" on onPress={answer} /> : (
                      <>
                        <Chip label="Turn on AI" on onPress={() => router.push('/ai-setup')} />
                        <Chip label="Add by hand" on={false} onPress={() => router.push('/add')} />
                      </>
                    )}
                  </View>
                </View>
              </View>
            ) : unanswered ? (
              <View style={styles.theirs} accessibilityLiveRegion="assertive">
                <Avatar size={28} />
                <View style={styles.answer}>
                  <T variant="body" color={error ? colors.neg : colors.inkSoft} style={styles.answerText}>
                    {error?.message ?? 'Stopped before answering.'}
                  </T>
                  <View style={styles.row}>
                    {error?.badKey ? <Chip label="Change the key" on={false} onPress={() => router.push('/ai-setup')} /> : null}
                    <Chip label="Try again" on={false} onPress={() => {
                      const queued = queuedTasks.find((task) => task.text === last?.text);
                      if (queued) retryQueued(queued);
                      else answer();
                    }} />
                  </View>
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.composerArea}>
            {photoError ? (
              <T variant="caption" color={colors.neg} accessibilityLiveRegion="assertive" style={{ paddingHorizontal: 6 }}>
                {photoError}
              </T>
            ) : null}
            {attaching ? (
              <View style={styles.row}>
                <AttachOption icon="camera-outline" label="Take a photo" onPress={() => attach('camera')} />
                <AttachOption icon="image-outline" label="Choose a photo" onPress={() => attach('library')} />
              </View>
            ) : null}
            <View style={[styles.composer, { backgroundColor: colors.surface, borderColor: colors.line }]}>
              {preparing ? (
                <View accessible accessibilityLabel="Getting the photo ready" style={[styles.preview, styles.preparing, { backgroundColor: colors.surfaceAlt }]}>
                  <ActivityIndicator color={colors.ink} />
                </View>
              ) : photo ? (
                <View style={styles.preview}>
                  <PhotoView photo={photo} width={64} square />
                  <Pressable
                    onPress={() => setPhoto(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Remove photo"
                    hitSlop={10}
                    style={[styles.removePhoto, { backgroundColor: colors.ink, borderColor: colors.surface }]}>
                    <Ionicons name="close" size={13} color={colors.bg} />
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.composerRow}>
                <Pressable
                  onPress={() => {
                    tap();
                    setAttaching(!attaching);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Add a photo"
                  accessibilityState={{ expanded: attaching }}
                  hitSlop={4}
                  style={styles.round}>
                  <Ionicons name={attaching ? 'close' : 'camera-outline'} size={23} color={colors.ink} />
                </Pressable>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  multiline
                  // Browsers make it two lines tall otherwise; phones size it to the text.
                  rows={Platform.OS === 'web' ? 1 : undefined}
                  maxLength={MAX_TEXT}
                  accessibilityLabel="Message"
                  placeholder={photo ? 'Add a message, or just send' : key ? 'Lunch 250…' : 'How much did I spend today?'}
                  placeholderTextColor={colors.inkFaint}
                  onFocus={() => {
                    typing.current = true;
                  }}
                  onBlur={() => {
                    typing.current = false;
                  }}
                  // On a computer Enter sends, and Shift+Enter starts a new line.
                  onKeyPress={(e) => {
                    const { key: pressed, shiftKey } = e.nativeEvent as { key: string; shiftKey?: boolean };
                    if (Platform.OS !== 'web' || pressed !== 'Enter' || shiftKey) return;
                    e.preventDefault();
                    send();
                  }}
                  style={[styles.input, { color: colors.ink }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
                />
                <PressScale
                  onPress={busy ? stop : send}
                  disabled={!busy && !canSend}
                  accessibilityRole="button"
                  accessibilityLabel={busy ? 'Stop' : 'Send'}
                  accessibilityState={{ disabled: !busy && !canSend }}
                  scaleTo={0.9}
                  style={[styles.round, { backgroundColor: busy || canSend ? colors.ink : colors.line }]}>
                  <Ionicons name={busy ? 'stop' : 'arrow-up'} size={busy ? 16 : 21} color={busy || canSend ? colors.bg : colors.inkFaint} />
                </PressScale>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
      <Modal
        visible={!!authActionId}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => { setAuthActionId(null); setAuthError(''); }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.62)', justifyContent: 'center', padding: 18 }}>
          <View style={{ backgroundColor: colors.bg, borderRadius: 28, paddingVertical: 28, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line }}>
            <PinPad
              title="Confirm it’s you"
              subtitle="Enter your Tally PIN to delete this transaction."
              error={authError}
              disabled={authBlocked}
              onComplete={verifySensitivePin}
              onBiometric={authBioReady ? verifySensitiveBiometric : undefined}
            />
            <View style={{ alignItems: 'center', paddingTop: 16 }}>
              <Chip label="Cancel" on={false} onPress={() => { setAuthActionId(null); setAuthError(''); }} />
            </View>
          </View>
        </View>
      </Modal>
      </SafeAreaView>
  );
}

function Avatar({ size }: { size: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.ink }]}>
      <Ionicons name="sparkles" size={size * 0.5} color={colors.bg} />
    </View>
  );
}
function AiActionCard({
  pending,
  onApprove,
  onDismiss,
  onUndo,
}: {
  pending: PendingAiAction;
  onApprove: () => void;
  onDismiss: () => void;
  onUndo: () => void;
}) {
  const { colors } = useAppTheme();
  const done = pending.status === 'done';
  const title = pending.undone ? 'Undone'
    : done ? 'Done'
      : pending.status === 'dismissed' ? 'Cancelled'
        : pending.requiresHistoryPermission ? 'Allow local history access'
          : 'Review action';
  return (
    <Card style={{ gap: 10, marginTop: 4, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={done ? 'checkmark-circle' : 'sparkles'} size={18} color={done ? colors.pos : colors.ink} />
        <T variant="bodyStrong">{title}</T>
      </View>
      <T variant="body" color={colors.inkSoft}>{pending.description}</T>
      {pending.status === 'waiting' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PrimaryButton label={pending.requiresHistoryPermission ? 'Allow access' : 'Confirm'} icon="checkmark" onPress={onApprove} />
          </View>
          <Chip label="Cancel" on={false} onPress={onDismiss} />
        </View>
      ) : null}
      {done && pending.undo && !pending.undone ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Chip label="Undo change" on={false} onPress={onUndo} />
        </View>
      ) : null}
    </Card>
  );
}

function PhotoView({ photo, width, square }: { photo: Photo; width: number; square?: boolean }) {
  const { colors } = useAppTheme();
  // Receipts are long: show the top part instead of a strip that fills the screen.
  const height = square ? width : Math.min(width * 1.4, (width * photo.height) / photo.width);
  return <Image source={{ uri: photo.uri }} accessibilityLabel="Your photo" resizeMode="cover" style={{ width, height, borderRadius: square ? 14 : 20, backgroundColor: colors.surfaceAlt }} />;
}

function AttachOption({ icon, label, onPress }: { icon: 'camera-outline' | 'image-outline'; label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} containerStyle={styles.fill} style={[styles.attach, { backgroundColor: colors.surface }]}>
      <Ionicons name={icon} size={19} color={colors.ink} />
      <T variant="label">{label}</T>
    </PressScale>
  );
}

/** Three dots taking turns, while the answer is on its way. */
function Typing() {
  return (
    <View style={styles.typing}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} />
      ))}
    </View>
  );
}

function Dot({ delay }: { delay: number }) {
  const { colors } = useAppTheme();
  const on = useSharedValue(0.3);
  useEffect(() => {
    on.set(withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 320 }), withTiming(0.3, { duration: 320 }), withTiming(0.3, { duration: 240 })), -1)));
  }, [on, delay]);
  const style = useAnimatedStyle(() => ({ opacity: on.get() }));
  return <Animated.View style={[styles.dot, { backgroundColor: colors.inkSoft }, style]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  side: { width: 92, flexDirection: 'row', gap: 8 },
  sideEnd: { justifyContent: 'flex-end' },
  setup: { alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 26, paddingBottom: 60 },
  content: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 14, gap: 18 },
  hello: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 8, paddingBottom: 20 },
  examples: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '82%', gap: 6 },
  bubble: { borderRadius: 22, borderBottomRightRadius: 7, paddingHorizontal: 16, paddingVertical: 11 },
  theirs: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  answer: { flex: 1, gap: 10 },
  answerText: { paddingTop: 3 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  composerArea: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10, gap: 8 },
  composer: { borderRadius: 27, borderWidth: 1, padding: 5 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, fontFamily: F.body, fontSize: 16, lineHeight: 22, maxHeight: 130, minHeight: 42, paddingTop: 10, paddingBottom: 10, paddingHorizontal: 4, textAlignVertical: 'center' },
  preview: { alignSelf: 'flex-start', margin: 6 },
  preparing: { width: 64, height: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  removePhoto: { position: 'absolute', top: -7, right: -7, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  attach: { height: 46, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
