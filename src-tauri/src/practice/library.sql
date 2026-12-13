-- Library: who wrote what, and who has borrowed it
CREATE TABLE authors (
  id INTEGER PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  country VARCHAR(40)
);

CREATE TABLE books (
  id INTEGER PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  author_id INTEGER NOT NULL,
  published INTEGER,
  copies INTEGER NOT NULL,
  FOREIGN KEY (author_id) REFERENCES authors (id)
);

CREATE TABLE members (
  id INTEGER PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  joined DATE NOT NULL
);

CREATE TABLE loans (
  id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL,
  member_id INTEGER NOT NULL,
  loaned_on DATE NOT NULL,
  returned_on DATE,
  FOREIGN KEY (book_id) REFERENCES books (id),
  FOREIGN KEY (member_id) REFERENCES members (id)
);

INSERT INTO authors VALUES
  (1, 'Jane Austen', 'England'),
  (2, 'R. K. Narayan', 'India'),
  (3, 'Chinua Achebe', 'Nigeria'),
  (4, 'Mary Shelley', 'England'),
  (5, 'Gabriel Garcia Marquez', 'Colombia');

INSERT INTO books VALUES
  (1, 'Pride and Prejudice', 1, 1813, 4),
  (2, 'Emma', 1, 1815, 2),
  (3, 'The Guide', 2, 1958, 3),
  (4, 'Malgudi Days', 2, 1943, 5),
  (5, 'Things Fall Apart', 3, 1958, 3),
  (6, 'Frankenstein', 4, 1818, 2),
  (7, 'One Hundred Years of Solitude', 5, 1967, 1);

INSERT INTO members VALUES
  (1, 'Sara', '2025-01-14'),
  (2, 'Omar', '2025-02-03'),
  (3, 'Meera', '2025-03-21'),
  (4, 'Daniel', '2025-06-09'),
  (5, 'Lina', '2026-01-05');

INSERT INTO loans VALUES
  (1, 1, 1, '2026-09-01', '2026-09-12'),
  (2, 3, 2, '2026-09-04', '2026-09-20'),
  (3, 5, 1, '2026-10-02', NULL),
  (4, 6, 3, '2026-10-11', '2026-10-25'),
  (5, 1, 4, '2026-11-03', NULL),
  (6, 7, 2, '2026-11-15', NULL),
  (7, 4, 3, '2026-11-20', '2026-12-01'),
  (8, 3, 1, '2026-12-02', NULL);
