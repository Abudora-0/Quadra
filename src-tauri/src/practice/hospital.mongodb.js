// Hospital: doctors name their department, appointments point at both people
db.dropDatabase();

db.doctors.insertMany([
  { _id: 1, name: 'Dr. Iyer', department: { name: 'Cardiology', floor: 2 } },
  { _id: 2, name: 'Dr. Khan', department: { name: 'Orthopaedics', floor: 1 } },
  { _id: 3, name: 'Dr. Mathew', department: { name: 'Paediatrics', floor: 3 } },
  { _id: 4, name: 'Dr. Ortiz', department: { name: 'Neurology', floor: 4 } },
  { _id: 5, name: 'Dr. Chen', department: { name: 'Cardiology', floor: 2 } },
]);

db.patients.insertMany([
  { _id: 1, name: 'Asha', born: ISODate('1998-04-12'), city: 'Kochi' },
  { _id: 2, name: 'Ben', born: ISODate('1975-11-30'), city: 'Pune' },
  { _id: 3, name: 'Carla', born: ISODate('2016-07-02'), city: 'Kochi' },
  { _id: 4, name: 'Dev', born: ISODate('1960-01-19'), city: 'Delhi' },
  { _id: 5, name: 'Esha', born: ISODate('1989-09-08'), city: 'Pune' },
  { _id: 6, name: 'Farid', born: ISODate('2019-03-25'), city: 'Chennai' },
]);

db.appointments.insertMany([
  { _id: 1, patient: 1, doctor: 1, date: ISODate('2026-10-05'), fee: 700 },
  { _id: 2, patient: 2, doctor: 2, date: ISODate('2026-10-07'), fee: 500 },
  { _id: 3, patient: 3, doctor: 3, date: ISODate('2026-10-19'), fee: 400 },
  { _id: 4, patient: 4, doctor: 1, date: ISODate('2026-11-02'), fee: 700 },
  { _id: 5, patient: 4, doctor: 4, date: ISODate('2026-11-09'), fee: 900 },
  { _id: 6, patient: 5, doctor: 2, date: ISODate('2026-11-18'), fee: 500 },
  { _id: 7, patient: 6, doctor: 3, date: ISODate('2026-12-01'), fee: 400 },
  { _id: 8, patient: 1, doctor: 5, date: ISODate('2026-12-08'), fee: 750 },
  { _id: 9, patient: 2, doctor: 1, date: ISODate('2026-12-10'), fee: 700 },
]);
