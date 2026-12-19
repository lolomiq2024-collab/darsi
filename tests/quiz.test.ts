import { describe, expect, it } from "vitest";
import { isQuizComplete, scoreQuiz } from "../lib/quiz";
import type { QuizQuestion } from "../lib/study-data";

const questions: QuizQuestion[] = [
  { id: "a", prompt: "A?", options: ["yes", "no"], correctIndex: 0, explanation: "A" },
  { id: "b", prompt: "B?", options: ["yes", "no"], correctIndex: 1, explanation: "B" },
];

describe("scoreQuiz", () => {
  it("scores selected answers and returns a percentage", () => {
    expect(scoreQuiz(questions, { a: 0, b: 0 })).toEqual({ correct: 1, total: 2, score: 50 });
  });

  it("treats unanswered questions as incorrect", () => {
    expect(scoreQuiz(questions, {})).toEqual({ correct: 0, total: 2, score: 0 });
  });

  it("handles an empty quiz without dividing by zero", () => {
    expect(scoreQuiz([], {})).toEqual({ correct: 0, total: 0, score: 0 });
  });
});

describe("isQuizComplete", () => {
  it("requires a valid answer for every question", () => {
    expect(isQuizComplete(questions, { a: 0 })).toBe(false);
    expect(isQuizComplete(questions, { a: 0, b: 1 })).toBe(true);
  });

  it("rejects invalid option indexes and empty quizzes", () => {
    expect(isQuizComplete(questions, { a: 0, b: 2 })).toBe(false);
    expect(isQuizComplete([], {})).toBe(false);
  });
});
