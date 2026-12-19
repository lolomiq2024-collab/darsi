import type { QuizQuestion } from "./study-data";

export function scoreQuiz(questions: QuizQuestion[], answers: Record<string, number>) {
  const correct = questions.reduce(
    (total, question) => total + (answers[question.id] === question.correctIndex ? 1 : 0),
    0,
  );
  const total = questions.length;
  return {
    correct,
    total,
    score: total === 0 ? 0 : Math.round((correct / total) * 100),
  };
}

export function isQuizComplete(questions: QuizQuestion[], answers: Record<string, number>) {
  return questions.length > 0 && questions.every((question) => Number.isInteger(answers[question.id]) && answers[question.id] >= 0 && answers[question.id] < question.options.length);
}
