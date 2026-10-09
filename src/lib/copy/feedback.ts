/** Feedback and sharing system: user-facing wording. */
export const FEEDBACK_COPY = {
  quiet: {
    title: "Rating and share prompts",
    on: "Quiet mode is on. We will not ask you to rate or share Libresci.",
    off: "We may occasionally ask how Libresci is working for you, never while you are working. You can always say “Not now”.",
    turnOn: "Turn on Quiet mode",
    turnOff: "Turn off Quiet mode",
    savedOn: "Quiet mode is on.",
    savedOff: "Quiet mode is off.",
  },
  rating: {
    title: "How is Libresci working for you?",
    hint: "Optional. It takes a few seconds, and nothing changes in your account whichever you choose.",
    starLabel: (n: number) => `${n} out of 5 stars`,
    commentLabel: "What went wrong? (private, only our team sees this)",
    commentPlaceholder: "Tell us what happened",
    send: "Send",
    notNow: "Not now",
    never: "Don't ask again",
    thanks: "Thank you. Your rating has been saved.",
    thanksLow: "Thank you for telling us. If something needs fixing, our support team can help.",
    support: "Contact support",
    reviewTitle: "Glad it helped. If you would like to say so publicly, you can leave a review:",
    reviewNote: "This is optional, and nothing is given in return.",
    failed: "We could not save that. Please try again.",
  },
};
