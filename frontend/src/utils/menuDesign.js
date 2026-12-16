// Design choices for the menu guests see after scanning a table QR.
// The owner picks them in Menu design; the guest page applies them.

export const DEFAULT_DESIGN = {
  theme: 'garden', layout: 'cards', font: 'classic', hero: 'full', sections: false, show_descriptions: true,
  headline: '', headline_ur: '', tagline: '', tagline_ur: '', featured_title: '', featured: [], badges: {}, category_order: [],
};

export const THEMES = {
  garden: { label: 'Garden', note: 'Fresh greens on warm cream', colors: ['#faf8f2', '#244c38', '#71845c'] },
  saffron: { label: 'Saffron', note: 'Warm spice tones, cosy and bright', colors: ['#fdf6ec', '#8a3b1d', '#d08a2e'] },
  charcoal: { label: 'Charcoal', note: 'Dark and modern, photos stand out', colors: ['#16181a', '#e3b062', '#f1ede4'] },
  ocean: { label: 'Ocean', note: 'Cool blues, light and clean', colors: ['#f4f8fa', '#17465f', '#3d8bb0'] },
};

export const LAYOUTS = {
  cards: { label: 'Photo cards', note: 'Big photos with the full story' },
  list: { label: 'Quick list', note: 'Small photos, more dishes per screen' },
  grid: { label: 'Photo grid', note: 'Two photos side by side, name and price' },
  classic: { label: 'Classic menu', note: 'No photos, like a printed menu' },
};

export const FONTS = {
  classic: { label: 'Classic', sample: 'Georgia, serif' },
  elegant: { label: 'Elegant', sample: "'Fraunces', Georgia, serif" },
  modern: { label: 'Modern', sample: "'Plus Jakarta Sans', sans-serif" },
};

export const BADGES = {
  new: 'New',
  popular: 'Popular',
  chef: "Chef's pick",
  value: 'Great value',
};

export const designOf = config => ({ ...DEFAULT_DESIGN, ...(config?.menu_design || {}) });

// Sections in the owner's order; any new section goes at the end in menu order.
export function orderedCategories(items, order = []) {
  const seen = [...new Set(items.map(item => item.category))];
  return [...order.filter(name => seen.includes(name)), ...seen.filter(name => !order.includes(name))];
}
