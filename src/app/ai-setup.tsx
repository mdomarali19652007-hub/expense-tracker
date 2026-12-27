import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { PrimaryButton } from '@/components/tx-form';
import { Card, Chip, IconButton, T } from '@/components/ui';
import { AI_PROVIDER_LABEL, AiError, checkKey, PHOTO_MODEL, TEXT_MODEL } from '@/lib/ai-entry';
import { clearAiKey, readAiKey, saveAiKey } from '@/lib/ai-key';
import { F, useAppTheme } from '@/theme/theme';

const KEYS_PAGE = 'https://console.groq.com/keys';

/** Add, replace or remove the Groq API key that the AI chat uses. The saved key is never shown again. */
export default function AiSetup() {
  const { colors } = useAppTheme();
  const [connected, setConnected] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askRemove, setAskRemove] = useState(false);

  useEffect(() => {
    readAiKey().then((k) => setConnected(!!k)).catch(() => {});
  }, []);

  const save = async () => {
    const clean = key.trim();
    if (!clean || busy) return;
    setBusy(true);
    setError('');
    try {
      await checkKey(clean);
      await saveAiKey(clean);
      // Opened directly, this screen has nothing behind it.
      if (router.canGoBack()) router.back();
      else router.replace('/assistant');
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Could not save the key on this phone.');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <T variant="bodyStrong">AI chat</T>
        <View style={{ width: 42 }} />
      </View>
      {/* Android needs this too: edge-to-edge windows no longer shrink for the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <T variant="title">{connected ? 'Your key is saved' : 'Connect the free AI'}</T>
          <T variant="body" color={colors.inkSoft}>
            {connected
              ? 'Paste a new key to replace it, or remove it to turn the AI chat off.'
              : 'Sign up at Groq, make an API key, then paste it here. Their free plan needs no card and is plenty for everyday entries.'}
          </T>
          <TextInput
            value={key}
            onChangeText={setKey}
            editable={!busy}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            accessibilityLabel="Groq API key"
            placeholder="gsk_…"
            placeholderTextColor={colors.inkFaint}
            onSubmitEditing={save}
            style={[
              styles.input,
              { color: colors.ink, backgroundColor: colors.surface },
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
          />
          {error ? (
            <T variant="body" color={colors.neg} accessibilityLiveRegion="assertive">
              {error}
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Get a free key" on={false} onPress={() => WebBrowser.openBrowserAsync(KEYS_PAGE).catch(() => setError(`Open ${KEYS_PAGE} in your browser.`))} />
            {connected ? <Chip label="Remove key" on={false} onPress={() => setAskRemove(true)} /> : null}
          </View>
          <Card style={{ gap: 8 }}>
            <T variant="bodyStrong">What gets sent</T>
            <T variant="body" color={colors.inkSoft}>
              Your recent chat and any attached photos, plus the names of your categories and accounts, go to Groq, the company that runs the AI. Your transaction history, balances, budgets and savings goals stay on this phone. Tally calculates answers from those records locally, and those local results are not sent back to Groq as chat history. Tally checks requested changes and asks you to confirm before applying them.
            </T>
            <T variant="body" color={colors.inkSoft}>
              The key stays in this phone’s secure storage and isn’t included in backups.
            </T>
          </Card>
          <Card style={{ gap: 8 }}>
            <T variant="bodyStrong">Provider status</T>
            <T variant="body" color={colors.inkSoft}>
              Configured service: {AI_PROVIDER_LABEL}. Text model: {TEXT_MODEL}. Photo model: {PHOTO_MODEL}. Tally is the app, not the model. ChatGPT account connection and Gemini/OpenRouter fallback are not configured yet. Tally does not add its own paid API or switch providers automatically; usage and any charges follow the Groq account tied to your key. When the free service or connection is unavailable, text requests can be saved in your encrypted on-device queue and retried manually.
            </T>
          </Card>
        </ScrollView>
        <View style={styles.footer}>
          <PrimaryButton label={busy ? 'Checking the key' : 'Save key'} icon="checkmark" disabled={busy || !key.trim()} onPress={save} />
        </View>
      </KeyboardAvoidingView>
      <ConfirmSheet
        visible={askRemove}
        icon="key"
        title="Remove your key?"
        message="The AI chat stops working until you add a key again."
        consequences={['The key is deleted from this phone', 'It still works elsewhere until you delete it on Groq’s website']}
        confirmLabel="Remove key"
        onConfirm={async () => {
          setAskRemove(false);
          await clearAiKey()
            .then(() => setConnected(false))
            .catch(() => setError('Could not remove the key. Try again.'));
        }}
        onCancel={() => setAskRemove(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, gap: 16 },
  input: { fontFamily: F.body, fontSize: 16, height: 54, borderRadius: 18, paddingHorizontal: 18 },
  footer: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
});
