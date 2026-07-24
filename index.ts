import { Hono } from 'hono';
import { cors } from 'hono/cors';
import Database from 'bun:sqlite';

// Database setup
const db = new Database(process.env.DATABASE_URL || './data/nutrition.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS foods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    calories REAL NOT NULL,
    protein REAL NOT NULL,
    carbs REAL NOT NULL,
    fat REAL NOT NULL,
    fiber REAL,
    sugar REAL,
    category TEXT,
    serving_size TEXT,
    image_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    food_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (food_id) REFERENCES foods(id)
  )
`);

// Seed initial data
const existingFoods = db.query('SELECT COUNT(*) as count FROM foods').get() as { count: number };
if (existingFoods.count === 0) {
  const foods = [
    ['Apple', 95, 0.5, 25, 0.3, 4.4, 19, 'Fruits', '1 medium (182g)', 'https://images.unsplash.com/photo-1568702846914-96b305d2uj28?w=400'],
    ['Banana', 105, 1.3, 27, 0.4, 3.1, 14, 'Fruits', '1 medium (118g)', 'https://images.unsplash.com/photo-1571771894821-9c9ab3a3c7df?w=400'],
    ['Chicken Breast', 165, 31, 0, 3.6, 0, 0, 'Proteins', '100g', 'https://images.unsplash.com/photo-1604503468506-a8da13d82791?w=400'],
    ['Salmon', 208, 20, 0, 13, 0, 0, 'Proteins', '100g', 'https://images.unsplash.com/photo-1574781330855-d0db8cc6a79c?w=400'],
    ['Brown Rice', 216, 5, 45, 1.8, 3.5, 0.7, 'Grains', '1 cup cooked (195g)', 'https://images.unsplash.com/photo-1516684732162-77cc0d875d42?w=400'],
    ['Broccoli', 55, 3.7, 11, 0.6, 5.1, 2.2, 'Vegetables', '1 cup chopped (91g)', 'https://images.unsplash.com/photo-1459411552884-841db9b3cc2a?w=400'],
    ['Avocado', 234, 2.9, 12, 21, 10, 0.7, 'Fruits', '1/2 avocado (100g)', 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b5a2?w=400'],
    ['Egg', 78, 6, 0.6, 5, 0, 0.6, 'Proteins', '1 large (50g)', 'https://images.unsplash.com/photo-1498654077810-12c21d4d6dc3?w=400'],
    ['Spinach', 7, 0.9, 1.1, 0.1, 0.7, 0.1, 'Vegetables', '1 cup raw (30g)', 'https://images.unsplash.com/photo-1576045052648-db73d4339ac8?w=400'],
    ['Almonds', 164, 6, 6, 14, 3.5, 1.2, 'Nuts & Seeds', '1 oz (28g)', 'https://images.unsplash.com/photo-1508061253366-f7a1589dc0e3?w=400'],
    ['Greek Yogurt', 100, 17, 6, 0.7, 0, 4.1, 'Dairy', '170g', 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=400'],
    ['Sweet Potato', 103, 2.3, 24, 0.1, 3.8, 5, 'Vegetables', '1 medium (114g)', 'https://images.unsplash.com/photo-1596097635121-14b63b7a0c19?w=400'],
    ['Oatmeal', 166, 6, 28, 3.6, 4, 1, 'Grains', '1 cup cooked (234g)', 'https://images.unsplash.com/photo-1517673132405-a56a62e8c8cd?w=400'],
    ['Orange', 62, 1.2, 15, 0.2, 3.1, 12, 'Fruits', '1 medium (131g)', 'https://images.unsplash.com/photo-1547514701-42782101795e?w=400'],
    ['Quinoa', 222, 8, 39, 3.6, 5, 0.9, 'Grains', '1 cup cooked (185g)', 'https://images.unsplash.com/photo-1586201375761-6d8b6a3c8a80?w=400'],
  ];

  const insert = db.prepare('INSERT INTO foods (name, calories, protein, carbs, fat, fiber, sugar, category, serving_size, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const food of foods) {
    insert.run(...food);
  }
}

const app = new Hono();

app.use('/*', cors());

// Serve static files from public folder
app.get('/', async (c) => {
  const file = Bun.file(`${import.meta.dir}/public/index.html`);
  return new Response(file);
});

app.get('/api/foods', (c) => {
  const category = c.req.query('category');
  const search = c.req.query('search');

  let query = 'SELECT * FROM foods';
  const params: string[] = [];
  const conditions: string[] = [];

  if (category) {
    conditions.push('category = ?');
    params.push(category);
  }

  if (search) {
    conditions.push('name LIKE ?');
    params.push(`%${search}%`);
  }

  if (conditions.length > 0) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  query += ' ORDER BY name';

  const foods = db.query(query).all(...params);
  return c.json(foods);
});

app.get('/api/foods/:id', (c) => {
  const id = c.req.param('id');
  const food = db.query('SELECT * FROM foods WHERE id = ?').get(id);

  if (!food) {
    return c.json({ error: 'Food not found' }, 404);
  }

  return c.json(food);
});

app.get('/api/categories', (c) => {
  const categories = db.query('SELECT DISTINCT category FROM foods ORDER BY category').all();
  return c.json(categories.map((c: any) => c.category));
});

app.get('/api/favorites', (c) => {
  const favorites = db.query(`
    SELECT f.* FROM foods f
    JOIN favorites fav ON f.id = fav.food_id
    ORDER BY fav.created_at DESC
  `).all();
  return c.json(favorites);
});

app.post('/api/favorites/:foodId', (c) => {
  const foodId = c.req.param('foodId');
  db.prepare('INSERT INTO favorites (food_id) VALUES (?)').run(foodId);
  return c.json({ success: true });
});

app.delete('/api/favorites/:foodId', (c) => {
  const foodId = c.req.param('foodId');
  db.prepare('DELETE FROM favorites WHERE food_id = ?').run(foodId);
  return c.json({ success: true });
});

export default {
  port: process.env.PORT || 3000,
  fetch: app.fetch,
};
