// CORVO — store settings. Change these any time; the whole site updates.
window.CORVO = {
  brand: "CORVO",
  whatsapp: "923120429652",          // international format, no "+" and no leading 0 (0312… → 92312…)
  whatsappDisplay: "0312 0429652",
  email: "corvo0006@gmail.com",
  instagram: "https://www.instagram.com/thecorvoofficial",
  instagramHandle: "@thecorvoofficial",
  currency: "Rs",
  defaultPrice: 5000,                  // shown on every product that has no price of its own yet
  // Delivery (PostEx): free in Lahore, free in Pakistan from freeFrom rupees, otherwise charge. No cash on delivery.
  // The same rules are written in terms.html, index.html, about.html and links.html.
  delivery: { freeCity: "Lahore", freeFrom: 2000, charge: 350 },
  // Orders come on WhatsApp only. To also get them by email, put the address here: checkout then asks for
  // the customer's email and sends both copies through FormSubmit (formsubmit.co). The first order sends
  // an activation email to this address; its link must be clicked once before orders arrive.
  orderEmail: "",
};
