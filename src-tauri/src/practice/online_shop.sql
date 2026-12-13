-- Online shop: customers, products and what they ordered
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  email VARCHAR(80) NOT NULL UNIQUE,
  city VARCHAR(40)
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  category VARCHAR(40) NOT NULL,
  price DECIMAL(8, 2) NOT NULL,
  stock INTEGER NOT NULL
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL,
  ordered_on DATE NOT NULL,
  status VARCHAR(20) NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers (id)
);

CREATE TABLE order_items (
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price DECIMAL(8, 2) NOT NULL,
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (order_id) REFERENCES orders (id),
  FOREIGN KEY (product_id) REFERENCES products (id)
);

INSERT INTO customers VALUES
  (1, 'Nisha', 'nisha@example.com', 'Bengaluru'),
  (2, 'Arjun', 'arjun@example.com', 'Mumbai'),
  (3, 'Grace', 'grace@example.com', 'Kochi'),
  (4, 'Yusuf', 'yusuf@example.com', 'Hyderabad'),
  (5, 'Tara', 'tara@example.com', 'Mumbai');

INSERT INTO products VALUES
  (1, 'Mechanical keyboard', 'Electronics', 3499.00, 25),
  (2, 'Wireless mouse', 'Electronics', 899.00, 60),
  (3, 'Desk lamp', 'Home', 1199.00, 18),
  (4, 'Notebook set', 'Stationery', 249.00, 200),
  (5, 'Water bottle', 'Home', 399.00, 75),
  (6, 'USB hub', 'Electronics', 1299.00, 0);

INSERT INTO orders VALUES
  (1, 1, '2026-10-03', 'delivered'),
  (2, 2, '2026-10-15', 'delivered'),
  (3, 1, '2026-11-01', 'delivered'),
  (4, 3, '2026-11-22', 'shipped'),
  (5, 4, '2026-12-04', 'shipped'),
  (6, 2, '2026-12-09', 'placed');

INSERT INTO order_items VALUES
  (1, 1, 1, 3499.00),
  (1, 2, 1, 899.00),
  (2, 4, 6, 249.00),
  (3, 3, 2, 1199.00),
  (4, 5, 3, 399.00),
  (4, 4, 2, 249.00),
  (5, 6, 1, 1299.00),
  (6, 2, 2, 899.00),
  (6, 5, 1, 399.00);
