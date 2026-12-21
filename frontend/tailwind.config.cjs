/* Build-time Tailwind config: reuses the theme from js/tailwind.config.js (also used by the CDN fallback). */
const base = require('./js/tailwind.config.js');

module.exports = {
  ...base,
  content: ['./index.html', './js/app.js', './js/panel.js'],
  plugins: [require('@tailwindcss/forms'), require('@tailwindcss/container-queries')]
};
