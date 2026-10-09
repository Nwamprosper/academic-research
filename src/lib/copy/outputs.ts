/** Renaming and deleting outputs, and follow-up questions on answers. */
export const OUTPUT_MANAGE_COPY = {
  menu: "Document options",
  rename: "Rename",
  renameLabel: "Document name",
  renameHint: "Leave empty to use the default name.",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  delete: "Delete",
  deleteTitle: "Delete this document?",
  deleteBody:
    "The document, its earlier versions, corrections, follow-up answers and exported files are removed permanently. Coins already spent are not returned.",
  deleteConfirm: "Delete permanently",
  deleting: "Deleting…",
  errors: {
    notFound: "This document could not be found.",
    titleInvalid: "Please keep the name under 120 characters.",
    busy: "This document is still being written or corrected. Try again once it has finished.",
    failed: "The document could not be deleted. Please try again.",
  },
  followUp: {
    title: "Ask a follow-up question",
    hint: "Answered from the same selected papers and your materials, with this answer as context.",
    placeholder: "For example: which of these studies used a qualitative design?",
    send: "Ask",
    sending: "Preparing…",
    earlier: "Earlier in this conversation",
    tooLong: (max: number) => `Please keep the question under ${max.toLocaleString("en-GB")} characters.`,
    empty: "Enter a follow-up question.",
  },
};
