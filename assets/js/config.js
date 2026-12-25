// CORVO — store settings. Change these any time; the whole site updates.
window.CORVO = {
  brand: "CORVO",
  whatsapp: "923120429652",          // international format, no "+" and no leading 0 (0312… → 92312…)
  whatsappDisplay: "0312 0429652",
  email: "sammughal0321@gmail.com",
  instagram: "https://www.instagram.com/thecorvoofficial",
  instagramHandle: "@thecorvoofficial",
  currency: "Rs",
  defaultPrice: 5000,                  // shown on every product that has no price of its own yet
  // Delivery (PostEx): free in Lahore, free in Pakistan from freeFrom rupees, otherwise charge. No cash on delivery.
  // The same rules are written in terms.html, index.html, about.html and links.html.
  delivery: { freeCity: "Lahore", freeFrom: 2000, charge: 350 },
  // Website orders are emailed here through FormSubmit (formsubmit.co). The first order sends
  // an activation email to this address; click the link in it once and orders start arriving.
  // Each order email has a one-tap WhatsApp link that asks the customer to confirm.
  orderEmail: "sammughal0321@gmail.com",
};
