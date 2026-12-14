import { useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { Button, Field } from '@/components/ui';
import { getMinistryQuizProgress, isCorrectMinistryAnswer, ministryQuizzes, normalizeQuizKeyword, type MinistryTeamId } from '@/domain/ministry-quizzes';
import { palette } from '@/theme/tokens';

export function MinistryQuizCard({ teamId, solved, onCorrect }: {
  teamId: MinistryTeamId;
  solved: readonly string[];
  onCorrect: (teamId: MinistryTeamId) => void;
}) {
  const [answer, setAnswer] = useState('');
  const [wrong, setWrong] = useState(false);
  const quiz = ministryQuizzes[teamId];
  const answered = solved.includes(teamId);
  const { correct, total } = getMinistryQuizProgress(solved);
  const canSubmit = normalizeQuizKeyword(answer).length > 0;

  function submit(value: string) {
    if (answered || !normalizeQuizKeyword(value)) return;
    if (!isCorrectMinistryAnswer(teamId, value)) {
      setWrong(true);
      return;
    }
    setWrong(false);
    Keyboard.dismiss();
    onCorrect(teamId);
  }

  return <View style={styles.panel}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>팀 사역 퀴즈</Text>
      <Text accessibilityLabel={`${total}문제 중 ${correct}문제 정답`} style={styles.count}>{correct}/{total} 정답</Text>
    </View>
    <Text style={styles.question}>{quiz.question}</Text>
    {!answered && <>
      <Field label="정답 키워드" placeholder="키워드를 입력해 주세요" value={answer}
        autoCorrect={false} autoCapitalize="none" maxLength={60} returnKeyType="done" submitBehavior="submit"
        onChangeText={value => { setAnswer(value); setWrong(false); }}
        onSubmitEditing={event => submit(event.nativeEvent.text)} style={wrong && styles.wrongInput} />
      <Button label="정답 확인" variant="secondary" icon="check" disabled={!canSubmit} onPress={() => submit(answer)} />
    </>}
    <View accessibilityLiveRegion="polite">
      {answered ? <View style={styles.result}>
        <AppIcon name="check" size={18} />
        <Text style={styles.resultText}>정답! {quiz.answer}</Text>
      </View> : wrong && <Text accessibilityRole="alert" style={styles.wrongText}>팀 소개를 살펴보고 다시 입력해 보세요.</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: 10, padding: 13, borderWidth: 1, borderColor: palette.border, borderRadius: 16, backgroundColor: palette.sageLight },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  title: { color: palette.forestDark, fontSize: 14, lineHeight: 20, fontWeight: '800' },
  count: { color: palette.forest, fontSize: 12, lineHeight: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  question: { color: palette.ink, fontSize: 15, lineHeight: 23, fontWeight: '700' },
  wrongInput: { borderColor: palette.danger },
  wrongText: { color: palette.danger, fontSize: 14, lineHeight: 21 },
  result: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  resultText: { flex: 1, color: palette.forestDark, fontSize: 14, lineHeight: 21, fontWeight: '700' },
});
