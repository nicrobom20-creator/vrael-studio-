// Indices match the product, features, design and timing choices in text.js.
// An empty base (null) requires a conversation, never a zero-price quote.
export const rates = {
  currency: 'RUB',
  discount: 30,
  products: [8000, 20000, 5000, 15000, 35000, 10000, null, 15000],
  features: [3000, 1500, 2500, 4000, 4000, 2000, 4500, 2500, 1500],
  designFactors: [1, 1.25, 1.5, 2],
  deadlineFactors: [1, 1, 1, 1, 1],
  days: [],
  serviceProduct: { web: 0, telegram: 2, ai: 5, mobile: 4 },
}
export const money = (amount, l) =>
  new Intl.NumberFormat(l ? 'en-US' : 'ru-RU', {
    style: 'currency',
    currency: rates.currency,
    maximumFractionDigits: 0,
  }).format(amount)
export function estimate([product, features, design, deadline], tariff = rates) {
  const base = tariff.products[product],
    extras = features.map((i) => tariff.features[i])
  const designK = tariff.designFactors[design],
    rush = tariff.deadlineFactors[deadline]
  const discount = tariff.discount ?? 0
  if (
    ![base, ...extras, designK, rush, discount].every((x) => Number.isFinite(x) && x >= 0) ||
    !base ||
    !designK ||
    !rush ||
    discount >= 100
  )
    return null
  const subtotal = Math.round((base + extras.reduce((a, b) => a + b, 0)) * designK * rush)
  const savings = Math.round((subtotal * discount) / 100)
  return { subtotal, savings, total: subtotal - savings }
}
export function starting(product, l) {
  const price = estimate([product, [], 0, 4])
  return price ? (l ? 'from ' : 'от ') + money(price.total, l) : l ? 'Let’s talk' : 'Обсудим'
}
export const deal = (l) =>
  rates.discount
    ? (l ? 'Launch offer −' : 'На старте −') + rates.discount + '%'
    : l
      ? 'Project estimate'
      : 'Стоимость проекта'
