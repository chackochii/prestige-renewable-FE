// The customer feedback form at the Close stage: the same questions on the
// client's page and when the office fills it in for them (prestige-renewable-BE
// feedbackService checks the answers).

export const EMPTY_FEEDBACK = { rating: 0, workmanship: 0, communication: 0, recommend: "", comments: "", issues: "", allowTestimonial: false };

export const STAR_QUESTIONS = [
  { key: "rating", label: "Overall, how happy are you?", required: true },
  { key: "workmanship", label: "Quality of the installation" },
  { key: "communication", label: "How well we kept you informed" },
];

export const RECOMMEND_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "No" },
];

export const feedbackComplete = (value) => value.rating > 0 && Boolean(value.recommend);
