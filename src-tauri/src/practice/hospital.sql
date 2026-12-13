-- Hospital: doctors, patients and their appointments
CREATE TABLE departments (
  id INTEGER PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  floor INTEGER NOT NULL
);

CREATE TABLE doctors (
  id INTEGER PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  department_id INTEGER NOT NULL,
  FOREIGN KEY (department_id) REFERENCES departments (id)
);

CREATE TABLE patients (
  id INTEGER PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  born DATE NOT NULL,
  city VARCHAR(40)
);

CREATE TABLE appointments (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL,
  doctor_id INTEGER NOT NULL,
  visit_date DATE NOT NULL,
  fee DECIMAL(8, 2) NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES patients (id),
  FOREIGN KEY (doctor_id) REFERENCES doctors (id)
);

INSERT INTO departments VALUES
  (1, 'Cardiology', 2),
  (2, 'Orthopaedics', 1),
  (3, 'Paediatrics', 3),
  (4, 'Neurology', 4);

INSERT INTO doctors VALUES
  (1, 'Dr. Iyer', 1),
  (2, 'Dr. Khan', 2),
  (3, 'Dr. Mathew', 3),
  (4, 'Dr. Ortiz', 4),
  (5, 'Dr. Chen', 1);

INSERT INTO patients VALUES
  (1, 'Asha', '1998-04-12', 'Kochi'),
  (2, 'Ben', '1975-11-30', 'Pune'),
  (3, 'Carla', '2016-07-02', 'Kochi'),
  (4, 'Dev', '1960-01-19', 'Delhi'),
  (5, 'Esha', '1989-09-08', 'Pune'),
  (6, 'Farid', '2019-03-25', 'Chennai');

INSERT INTO appointments VALUES
  (1, 1, 1, '2026-10-05', 700.00),
  (2, 2, 2, '2026-10-07', 500.00),
  (3, 3, 3, '2026-10-19', 400.00),
  (4, 4, 1, '2026-11-02', 700.00),
  (5, 4, 4, '2026-11-09', 900.00),
  (6, 5, 2, '2026-11-18', 500.00),
  (7, 6, 3, '2026-12-01', 400.00),
  (8, 1, 5, '2026-12-08', 750.00),
  (9, 2, 1, '2026-12-10', 700.00);
