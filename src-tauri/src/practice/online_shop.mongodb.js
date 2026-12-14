// Online shop: each order holds its own items
db.dropDatabase();

db.customers.insertMany([
  { _id: 1, name: 'Nisha', email: 'nisha@example.com', city: 'Bengaluru' },
  { _id: 2, name: 'Arjun', email: 'arjun@example.com', city: 'Mumbai' },
  { _id: 3, name: 'Grace', email: 'grace@example.com', city: 'Kochi' },
  { _id: 4, name: 'Yusuf', email: 'yusuf@example.com', city: 'Hyderabad' },
  { _id: 5, name: 'Tara', email: 'tara@example.com', city: 'Mumbai' },
]);

db.products.insertMany([
  { _id: 1, name: 'Mechanical keyboard', category: 'Electronics', price: 3499, stock: 25 },
  { _id: 2, name: 'Wireless mouse', category: 'Electronics', price: 899, stock: 60 },
  { _id: 3, name: 'Desk lamp', category: 'Home', price: 1199, stock: 18 },
  { _id: 4, name: 'Notebook set', category: 'Stationery', price: 249, stock: 200 },
  { _id: 5, name: 'Water bottle', category: 'Home', price: 399, stock: 75 },
  { _id: 6, name: 'USB hub', category: 'Electronics', price: 1299, stock: 0 },
]);

db.orders.insertMany([
  { _id: 1, customer: 1, orderedOn: ISODate('2026-10-03'), status: 'delivered', items: [
    { product: 1, quantity: 1, unitPrice: 3499 },
    { product: 2, quantity: 1, unitPrice: 899 },
  ] },
  { _id: 2, customer: 2, orderedOn: ISODate('2026-10-15'), status: 'delivered', items: [{ product: 4, quantity: 6, unitPrice: 249 }] },
  { _id: 3, customer: 1, orderedOn: ISODate('2026-11-01'), status: 'delivered', items: [{ product: 3, quantity: 2, unitPrice: 1199 }] },
  { _id: 4, customer: 3, orderedOn: ISODate('2026-11-22'), status: 'shipped', items: [
    { product: 5, quantity: 3, unitPrice: 399 },
    { product: 4, quantity: 2, unitPrice: 249 },
  ] },
  { _id: 5, customer: 4, orderedOn: ISODate('2026-12-04'), status: 'shipped', items: [{ product: 6, quantity: 1, unitPrice: 1299 }] },
  { _id: 6, customer: 2, orderedOn: ISODate('2026-12-09'), status: 'placed', items: [
    { product: 2, quantity: 2, unitPrice: 899 },
    { product: 5, quantity: 1, unitPrice: 399 },
  ] },
]);
