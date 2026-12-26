import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EntryCardView } from '@/components/entry-card';
import { Backdrop } from '@/components/motion';
import { PrimaryButton } from '@/components/tx-form';
import { Card, Chip, IconButton, PressScale, T, tap } from '@/components/ui';
import { AiError, ask, MAX_TEXT, readyToSave, type AiAction, type AiContext, type ChatMessage, type EntryCard, type PendingAiAction, type Photo } from '@/lib/ai-entry';
import { describePendingAction, findActionMatches, runAiReadAction } from '@/lib/ai-actions';
import { readAiKey } from '@/lib/ai-key';
import { categoryOf, expenseCategories, incomeCategories } from '@/lib/categories';
import { chatNow, setChat, useChat } from '@/lib/chat';
import { currencyCode, currencyDecimals, money } from '@/lib/format';
import { getPhoto, PhotoError, recoverPhoto } from '@/lib/photo';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

const EXAMPLES = ['Lunch 250 and a bus for 40', 'Got my salary, 45k', 'Netflix 1,100 every month'];

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const ACTION_ROUTES: Record<NonNullable<AiAction['screen']>, string> = {
  home: '/', activity: '/activity', budgets: '/budgets', insights: '/insights', accounts: '/accounts',
  goals: '/goals', reports: '/reports', recurring: '/recurring', settings: '/settings', categories: '/categories',
};

/** A chat with the AI. It answers with a card of what it would add, and only the user's tap saves it. */
export default function Assistant() {
  const { colors } = useAppTheme();
  const { txs, accounts, budgets, monthlyBudget, rollover, goals, add, addRecurring, remove, removeAndWait, saveLimits, setMonthlyBudget, saveGoal } = useStore();
  /** undefined while it's being read from the phone. */
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const messages = useChat();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [attaching, setAttaching] = useState(false);
  /** From opening the camera or picker until the photo is shrunk and ready to send. */
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; badKey: boolean } | null>(null);
  const [photoError, setPhotoError] = useState('');
  const request = useRef<AbortController | null>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  /** Set when something was said, so opening a field on a card doesn't also jump to the end. */
  const follow = useRef(true);
  const typing = useRef(false);
  /** Cards being saved right now, so a double tap can't add them twice. */
  const saved = useRef(new Set<string>());
  const runningActions = useRef(new Set<string>());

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
      if (action.type === 'set_monthly_budget' && action.amount !== null) {
        await setMonthlyBudget(action.amount);
      } else if (action.type === 'set_category_budget' && action.amount !== null && action.category) {
        await saveLimits({ ...budgets, [action.category]: action.amount });
      } else if (action.type === 'create_goal' && action.amount !== null) {
        await saveGoal({
          name: action.name,
          target: action.amount,
          saved: 0,
          icon: 'flag-outline',
          color: '#FFCF5C',
          deadline: action.deadline ? new Date(`${action.deadline}T12:00:00`).toISOString() : undefined,
        });
      } else if (action.type === 'delete_transaction' && pending.targetId) {
        if (!txs.some((tx) => tx.id === pending.targetId)) throw new Error('That transaction is no longer available.');
        await removeAndWait(pending.targetId);
      } else {
        throw new Error('This action is no longer valid. Please ask again.');
      }
      setAction(id, { status: 'done' });
      const doneText = action.type === 'delete_transaction' ? 'Deleted the transaction.'
        : action.type === 'create_goal' ? `Created your “${action.name}” savings goal.`
          : action.type === 'set_category_budget' ? `Updated the ${categoryOf(action.category ?? '').label} limit.`
            : 'Updated your monthly budget.';
      setChat([...chatNow(), { id: newId(), from: 'ai', text: doneText }]);
    } catch (e) {
      setChat([...chatNow(), { id: newId(), from: 'ai', text: e instanceof Error ? e.message : 'Could not complete that action.' }]);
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
      currency: currencyCode(),
      decimals: currencyDecimals(),
      defaultAccount: { expense: lastAccount('expense'), income: lastAccount('income') },
      now: new Date(),
    };
  };

  /** Asks the AI to answer the last message. */
  const answer = async () => {
    if (!key || request.current) return;
    const abort = new AbortController();
    request.current = abort;
    follow.current = true;
    setBusy(true);
    setError(null);
    try {
      const ctx = context();
      const reply = await ask(chatNow(), ctx, key, abort.signal);
      if (abort.signal.aborted) return;

      if (reply.action.type === 'navigate' && reply.action.screen) {
        router.replace(ACTION_ROUTES[reply.action.screen] as never);
        return;
      }

      let replyText = reply.text;
      let pending: PendingAiAction | undefined;
      let localOnly = false;
      if (['monthly_summary', 'top_expenses', 'account_balance', 'budget_status', 'goal_status', 'find_transactions'].includes(reply.action.type)) {
        localOnly = true;
        replyText = [replyText, runAiReadAction(reply.action, ctx)].filter(Boolean).join('\n\n');
      } else if (['set_monthly_budget', 'set_category_budget', 'create_goal', 'delete_transaction'].includes(reply.action.type)) {
        if (reply.action.type === 'delete_transaction') {
          localOnly = true;
          const matches = findActionMatches(reply.action, ctx);
          if (matches.length === 1) {
            pending = { action: reply.action, status: 'waiting', targetId: matches[0].id, description: describePendingAction(reply.action, matches[0]) };
          } else if (!matches.length) {
            replyText = `${replyText}\n\nI couldn't find a matching transaction. Try a more specific name or date.`;
          } else {
            replyText = `${replyText}\n\nI found ${matches.length} matching transactions. Tell me a more specific name or date so I don't delete the wrong one:\n${matches.slice(0, 6).map((tx) => `• ${tx.title} — ${money(tx.amount)} (${new Date(tx.date).toLocaleDateString()})`).join('\n')}`;
          }
        } else {
          pending = { action: reply.action, status: 'waiting', description: describePendingAction(reply.action) };
        }
      }

      // A new card replaces any older entry proposal still waiting for approval.
      const before = reply.entries.length
        ? chatNow().map((m): ChatMessage => (m.from === 'ai' && m.card?.status === 'waiting' ? { ...m, card: { ...m.card, status: 'replaced' } } : m))
        : chatNow();
      setChat([
        ...before,
        { id: newId(), from: 'ai', text: replyText, card: reply.entries.length ? { entries: reply.entries, status: 'waiting', ids: [] } : undefined, action: pending, localOnly },
      ]);
    } catch (e) {
      if (abort.signal.aborted) return;
      setError(e instanceof AiError ? { message: e.message, badKey: e.badKey } : { message: 'Something went wrong. Try again.', badKey: false });
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(false);
      }
    }
  };

  const send = () => {
    const said = text.trim();
    if ((!said && !photo) || busy || preparing || !key) return;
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
  };

  const startNew = () => {
    stop();
    setChat([]);
    setError(null);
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

  const approve = (id: string, card: EntryCard) => {
    if (saved.current.has(id)) return;
    saved.current.add(id);
    const entries = card.entries.flatMap((e) => readyToSave(e, { categories: [...expenseCategories(), ...incomeCategories()], accounts }) ?? []);
    const ids = entries.map(({ tx, repeat }) => {
      const txId = add(tx);
      if (repeat) addRecurring({ ...tx, id: txId }, repeat).catch((e) => console.warn('Could not schedule repeat', e));
      return txId;
    });
    setCard(id, { status: 'added', entries, ids });
  };

  const undo = (id: string, card: EntryCard) => {
    card.ids.forEach(remove);
    saved.current.delete(id);
    // Back to a card that can be changed and approved, unless a newer one is already waiting.
    const newer = chatNow().some((m) => m.from === 'ai' && m.card?.status === 'waiting');
    setCard(id, { status: newer ? 'dismissed' : 'waiting', ids: [] });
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

      {key === undefined ? null : !key ? (
        <View style={[styles.fill, styles.setup]}>
          <Ionicons name="sparkles" size={34} color={colors.ink} />
          <T variant="title" style={{ textAlign: 'center' }}>
            Just tell me about it
          </T>
          <T variant="body" color={colors.inkSoft} style={{ textAlign: 'center' }}>
            Write “lunch 250, bus 40 yesterday” or send a photo of a receipt. AI fills in the details, and you approve them. It’s free, and takes a minute to set up.
          </T>
          <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
            <PrimaryButton label="Set it up" icon="arrow-forward" onPress={() => router.push('/ai-setup')} />
          </View>
        </View>
      ) : (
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
            {messages.length ? null : (
              <View style={styles.hello}>
                <Avatar size={52} />
                <T variant="title" style={{ textAlign: 'center' }}>
                  What did your wallet do?
                </T>
                <T variant="body" color={colors.inkSoft} style={{ textAlign: 'center' }}>
                  Tell me what you spent, earned or moved, or send a photo of a receipt. Nothing is saved until you approve it.
                </T>
                <View style={styles.examples}>
                  {EXAMPLES.map((x) => (
                    <Chip key={x} label={x} on={false} onPress={() => setText(x)} />
                  ))}
                </View>
              </View>
            )}
            {messages.map((m) =>
              m.from === 'user' ? (
                <Animated.View key={m.id} entering={FadeIn.duration(160)} style={styles.mine}>
                  {m.photo ? <PhotoView photo={m.photo} width={190} /> : null}
                  {m.text ? (
                    <View style={[styles.bubble, { backgroundColor: colors.ink }]}>
                      <T variant="body" color={colors.bg} selectable>
                        {m.text}
                      </T>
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
                    {m.card ? (
                      <EntryCardView
                        card={m.card}
                        // Taking every entry out is the same as not adding any.
                        onChange={(entries) => setCard(m.id, entries.length ? { entries } : { status: 'dismissed' })}
                        onApprove={() => m.card && approve(m.id, m.card)}
                        onDismiss={() => setCard(m.id, { status: 'dismissed' })}
                        onUndo={() => m.card && undo(m.id, m.card)}
                      />
                    ) : null}
                    {m.action ? (
                      <AiActionCard
                        pending={m.action}
                        onApprove={() => applyAction(m.id, m.action!)}
                        onDismiss={() => setAction(m.id, { status: 'dismissed' })}
                      />
                    ) : null}
                  </View>
                </Animated.View>
              ),
            )}
            {busy ? (
              <View style={styles.theirs} accessible accessibilityLabel="The AI is writing" accessibilityLiveRegion="polite">
                <Avatar size={28} />
                <Typing />
              </View>
            ) : null}
            {unanswered ? (
              <View style={styles.theirs} accessibilityLiveRegion="assertive">
                <Avatar size={28} />
                <View style={styles.answer}>
                  <T variant="body" color={error ? colors.neg : colors.inkSoft} style={styles.answerText}>
                    {error?.message ?? 'Stopped before answering.'}
                  </T>
                  <View style={styles.row}>
                    {error?.badKey ? <Chip label="Change the key" on={false} onPress={() => router.push('/ai-setup')} /> : null}
                    <Chip label="Try again" on={false} onPress={answer} />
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
                  placeholder={photo ? 'Add a message, or just send' : 'Lunch 250…'}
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

function AiActionCard({ pending, onApprove, onDismiss }: { pending: PendingAiAction; onApprove: () => void; onDismiss: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Card style={{ gap: 10, marginTop: 4, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={pending.status === 'done' ? 'checkmark-circle' : 'sparkles'} size={18} color={pending.status === 'done' ? colors.pos : colors.ink} />
        <T variant="bodyStrong">{pending.status === 'done' ? 'Done' : pending.status === 'dismissed' ? 'Cancelled' : 'Review action'}</T>
      </View>
      <T variant="body" color={colors.inkSoft}>{pending.description}</T>
      {pending.status === 'waiting' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><PrimaryButton label="Confirm" icon="checkmark" onPress={onApprove} /></View>
          <Chip label="Cancel" on={false} onPress={onDismiss} />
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
