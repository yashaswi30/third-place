const CATEGORY_LABEL_PALETTE = [
  "#136a45",
  "#2f6f9f",
  "#7a4ea3",
  "#9a5a1a",
  "#a13f6b",
  "#3b6f4e",
  "#315f7d",
  "#6a5a1a",
];

export const getEventCategoryColor = (category?: string | null) => {
  if (!category) return CATEGORY_LABEL_PALETTE[0];
  let hash = 0;
  for (let index = 0; index < category.length; index += 1) {
    hash = (hash << 5) - hash + category.charCodeAt(index);
    hash |= 0;
  }
  return CATEGORY_LABEL_PALETTE[Math.abs(hash) % CATEGORY_LABEL_PALETTE.length];
};
