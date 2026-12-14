// Library: books carry their author, members carry their loans
db.dropDatabase();

db.books.insertMany([
  { _id: 1, title: 'Pride and Prejudice', author: { name: 'Jane Austen', country: 'England' }, published: 1813, copies: 4 },
  { _id: 2, title: 'Emma', author: { name: 'Jane Austen', country: 'England' }, published: 1815, copies: 2 },
  { _id: 3, title: 'The Guide', author: { name: 'R. K. Narayan', country: 'India' }, published: 1958, copies: 3 },
  { _id: 4, title: 'Malgudi Days', author: { name: 'R. K. Narayan', country: 'India' }, published: 1943, copies: 5 },
  { _id: 5, title: 'Things Fall Apart', author: { name: 'Chinua Achebe', country: 'Nigeria' }, published: 1958, copies: 3 },
  { _id: 6, title: 'Frankenstein', author: { name: 'Mary Shelley', country: 'England' }, published: 1818, copies: 2 },
  { _id: 7, title: 'One Hundred Years of Solitude', author: { name: 'Gabriel Garcia Marquez', country: 'Colombia' }, published: 1967, copies: 1 },
]);

db.members.insertMany([
  { _id: 1, name: 'Sara', joined: ISODate('2025-01-14'), loans: [
    { book: 1, out: ISODate('2026-09-01'), back: ISODate('2026-09-12') },
    { book: 5, out: ISODate('2026-10-02'), back: null },
    { book: 3, out: ISODate('2026-12-02'), back: null },
  ] },
  { _id: 2, name: 'Omar', joined: ISODate('2025-02-03'), loans: [
    { book: 3, out: ISODate('2026-09-04'), back: ISODate('2026-09-20') },
    { book: 7, out: ISODate('2026-11-15'), back: null },
  ] },
  { _id: 3, name: 'Meera', joined: ISODate('2025-03-21'), loans: [
    { book: 6, out: ISODate('2026-10-11'), back: ISODate('2026-10-25') },
    { book: 4, out: ISODate('2026-11-20'), back: ISODate('2026-12-01') },
  ] },
  { _id: 4, name: 'Daniel', joined: ISODate('2025-06-09'), loans: [{ book: 1, out: ISODate('2026-11-03'), back: null }] },
  { _id: 5, name: 'Lina', joined: ISODate('2026-01-05'), loans: [] },
]);
