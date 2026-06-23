import { useState, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthStore } from '@anon-chat/shared';
import type { VerifyCodeResult } from '@anon-chat/shared';
import { colors, spacing, radius, typography } from '../src/theme';

type AuthMode = 'login' | 'register';
type RegisterStep = 'phone' | 'code' | 'account';

function validatePassword(pw: string) {
  return {
    minLength: pw.length >= 8,
    hasLower: /[a-z]/.test(pw),
    hasUpper: /[A-Z]/.test(pw),
    hasNumber: /[0-9]/.test(pw),
  };
}

function isPasswordValid(pw: string) {
  const v = validatePassword(pw);
  return v.minLength && v.hasLower && v.hasUpper && v.hasNumber;
}

export default function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [registerStep, setRegisterStep] = useState<RegisterStep>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');

  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const sendCode = useAuthStore((s) => s.sendCode);
  const verifyCode = useAuthStore((s) => s.verifyCode);
  const registerFn = useAuthStore((s) => s.register);
  const loginFn = useAuthStore((s) => s.login);
  const clearError = useAuthStore((s) => s.clearError);
  const deleteAccountByPhone = useAuthStore((s) => s.deleteAccountByPhone);

  const pwChecks = useMemo(() => validatePassword(password), [password]);
  const pwValid = pwChecks.minLength && pwChecks.hasLower && pwChecks.hasUpper && pwChecks.hasNumber;

  // --- Login (direct phone + password, no SMS) ---
  const handleLogin = async () => {
    if (!phone.trim() || !password.trim()) return;
    try {
      await loginFn(phone.trim(), password.trim());
    } catch {
      // error is set in store
    }
  };

  // --- Register Step 1: Send Code ---
  const handleSendCode = async () => {
    if (!phone.trim()) return;
    try {
      await sendCode(phone.trim(), 'register');
      setRegisterStep('code');
    } catch {
      // error is set in store
    }
  };

  // --- Register Step 2: Verify Code ---
  const handleVerifyCode = async () => {
    if (!code.trim()) return;
    try {
      const result: VerifyCodeResult = await verifyCode(phone.trim(), code.trim(), 'register');
      if (result.verified) {
        if (result.existingAccount) {
          // Existing account detected - show alert
          Alert.alert(
            '기존 계정 감지',
            `이 전화번호로 등록된 계정이 이미 존재합니다.\n\n닉네임: ${result.existingAccount.nickname}\n태그: #${result.existingAccount.uniqueTag}`,
            [
              {
                text: '로그인으로 전환',
                onPress: () => {
                  setMode('login');
                  setRegisterStep('phone');
                  setCode('');
                  setNickname('');
                  setPassword('');
                  clearError();
                },
              },
              {
                text: '계정 삭제 후 재가입',
                style: 'destructive',
                onPress: () => {
                  Alert.alert(
                    '계정 삭제 확인',
                    '기존 계정의 모든 데이터가 삭제됩니다. 정말 삭제하시겠습니까?',
                    [
                      { text: '취소', style: 'cancel' },
                      {
                        text: '삭제',
                        style: 'destructive',
                        onPress: async () => {
                          try {
                            await deleteAccountByPhone(phone.trim());
                            setRegisterStep('account');
                          } catch {
                            // error in store
                          }
                        },
                      },
                    ],
                  );
                },
              },
              { text: '취소', style: 'cancel' },
            ],
          );
        } else {
          setRegisterStep('account');
        }
      }
    } catch {
      // error is set in store
    }
  };

  // --- Register Step 3: Create Account ---
  const handleRegister = async () => {
    if (!password.trim() || !nickname.trim() || !pwValid) return;
    try {
      await registerFn(phone.trim(), password.trim(), nickname.trim());
    } catch {
      // error is set in store
    }
  };

  const switchMode = () => {
    clearError();
    setMode((m) => (m === 'login' ? 'register' : 'login'));
    setRegisterStep('phone');
    setCode('');
    setPassword('');
    setNickname('');
  };

  const goBack = () => {
    clearError();
    if (registerStep === 'account') setRegisterStep('code');
    else if (registerStep === 'code') setRegisterStep('phone');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.title} selectable={false}>AnonChat</Text>
            <Text style={styles.subtitle} selectable={false}>
              {mode === 'login' ? '로그인' : '회원가입'}
            </Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* ===== LOGIN MODE ===== */}
            {mode === 'login' && (
              <>
                <Text style={styles.label}>전화번호</Text>
                <TextInput
                  style={styles.input}
                  placeholder="01012345678"
                  placeholderTextColor={colors.text.tertiary}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  autoFocus
                />

                <Text style={styles.label}>비밀번호</Text>
                <TextInput
                  style={styles.input}
                  placeholder="비밀번호를 입력하세요"
                  placeholderTextColor={colors.text.tertiary}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />

                <TouchableOpacity
                  style={[
                    styles.button,
                    (!phone.trim() || !password.trim()) && styles.buttonDisabled,
                  ]}
                  onPress={handleLogin}
                  disabled={isLoading || !phone.trim() || !password.trim()}
                >
                  {isLoading ? (
                    <ActivityIndicator color={colors.text.inverse} size="small" />
                  ) : (
                    <Text style={styles.buttonText}>로그인</Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            {/* ===== REGISTER MODE ===== */}

            {/* Register Step 1: Phone */}
            {mode === 'register' && registerStep === 'phone' && (
              <>
                <Text style={styles.label}>전화번호</Text>
                <TextInput
                  style={styles.input}
                  placeholder="01012345678"
                  placeholderTextColor={colors.text.tertiary}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  autoFocus
                />
                <TouchableOpacity
                  style={[styles.button, !phone.trim() && styles.buttonDisabled]}
                  onPress={handleSendCode}
                  disabled={isLoading || !phone.trim()}
                >
                  {isLoading ? (
                    <ActivityIndicator color={colors.text.inverse} size="small" />
                  ) : (
                    <Text style={styles.buttonText}>인증 코드 발송</Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            {/* Register Step 2: Code Verification */}
            {mode === 'register' && registerStep === 'code' && (
              <>
                <TouchableOpacity onPress={goBack}>
                  <Text style={styles.backLink}>{'< 뒤로'}</Text>
                </TouchableOpacity>
                <Text style={styles.label}>인증 코드</Text>
                <Text style={styles.hint}>{phone}로 전송된 6자리 코드를 입력하세요</Text>
                <TextInput
                  style={styles.input}
                  placeholder="000000"
                  placeholderTextColor={colors.text.tertiary}
                  value={code}
                  onChangeText={setCode}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoFocus
                />
                <TouchableOpacity
                  style={[styles.button, !code.trim() && styles.buttonDisabled]}
                  onPress={handleVerifyCode}
                  disabled={isLoading || !code.trim()}
                >
                  {isLoading ? (
                    <ActivityIndicator color={colors.text.inverse} size="small" />
                  ) : (
                    <Text style={styles.buttonText}>인증</Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            {/* Register Step 3: Account Details */}
            {mode === 'register' && registerStep === 'account' && (
              <>
                <TouchableOpacity onPress={goBack}>
                  <Text style={styles.backLink}>{'< 뒤로'}</Text>
                </TouchableOpacity>

                <Text style={styles.label}>닉네임</Text>
                <TextInput
                  style={styles.input}
                  placeholder="닉네임을 입력하세요"
                  placeholderTextColor={colors.text.tertiary}
                  value={nickname}
                  onChangeText={setNickname}
                  maxLength={20}
                  autoFocus
                />

                <Text style={styles.label}>비밀번호</Text>
                <TextInput
                  style={styles.input}
                  placeholder="비밀번호를 입력하세요"
                  placeholderTextColor={colors.text.tertiary}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />

                {/* Password validation checklist */}
                {password.length > 0 && (
                  <View style={styles.pwChecklist}>
                    <PwCheck ok={pwChecks.minLength} label="8자 이상" />
                    <PwCheck ok={pwChecks.hasLower} label="소문자 포함" />
                    <PwCheck ok={pwChecks.hasUpper} label="대문자 포함" />
                    <PwCheck ok={pwChecks.hasNumber} label="숫자 포함" />
                  </View>
                )}

                <TouchableOpacity
                  style={[
                    styles.button,
                    (!nickname.trim() || !pwValid) && styles.buttonDisabled,
                  ]}
                  onPress={handleRegister}
                  disabled={isLoading || !nickname.trim() || !pwValid}
                >
                  {isLoading ? (
                    <ActivityIndicator color={colors.text.inverse} size="small" />
                  ) : (
                    <Text style={styles.buttonText}>회원가입</Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            {/* Mode Toggle */}
            <TouchableOpacity style={styles.switchBtn} onPress={switchMode}>
              <Text style={styles.switchText}>
                {mode === 'login'
                  ? '계정이 없으신가요? 회원가입'
                  : '이미 계정이 있으신가요? 로그인'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PwCheck({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={styles.pwCheckRow}>
      <Text style={[styles.pwCheckIcon, ok && styles.pwCheckIconOk]}>
        {ok ? '✓' : '✗'}
      </Text>
      <Text style={[styles.pwCheckLabel, ok && styles.pwCheckLabelOk]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  card: {
    backgroundColor: colors.background.secondary,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    borderRadius: radius.xl,
    padding: spacing.xl,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: typography.body.fontSize,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  label: {
    fontSize: typography.caption.fontSize,
    fontWeight: '600',
    color: colors.text.secondary,
    marginBottom: 6,
    marginTop: spacing.md,
  },
  hint: {
    fontSize: typography.caption.fontSize,
    color: colors.text.tertiary,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.background.secondary,
    borderWidth: 1,
    borderColor: colors.border.primary,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: typography.body.fontSize,
    color: colors.text.primary,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    fontSize: typography.body.fontSize,
    fontWeight: '700',
    color: colors.text.inverse,
  },
  errorBox: {
    backgroundColor: '#1A0000',
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  errorText: {
    fontSize: typography.caption.fontSize,
    color: colors.error,
  },
  switchBtn: {
    marginTop: spacing.xl,
    alignItems: 'center',
  },
  switchText: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
  },
  backLink: {
    fontSize: typography.caption.fontSize,
    color: colors.text.secondary,
    marginBottom: spacing.sm,
  },
  pwChecklist: {
    marginTop: spacing.sm,
    gap: 4,
  },
  pwCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pwCheckIcon: {
    fontSize: 12,
    color: colors.error,
    fontWeight: '700',
    width: 14,
  },
  pwCheckIconOk: {
    color: '#22C55E',
  },
  pwCheckLabel: {
    fontSize: 12,
    color: colors.text.tertiary,
  },
  pwCheckLabelOk: {
    color: '#22C55E',
  },
});
