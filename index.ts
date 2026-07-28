import { Hono } from 'hono';
import { cors } from 'hono/cors';
import Database from 'bun:sqlite';
import { mkdirSync } from 'fs';

const dbPath = process.env.DATABASE_URL || `${import.meta.dir}/data/nutrition.db`;
mkdirSync(`${import.meta.dir}/data`, { recursive: true });
const db = new Database(dbPath);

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
  );

  CREATE TABLE IF NOT EXISTS meal_plan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_start TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    meal_type TEXT NOT NULL,
    food_id INTEGER,
    custom_name TEXT,
    FOREIGN KEY (food_id) REFERENCES foods(id)
  );

  CREATE TABLE IF NOT EXISTS shopping_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_start TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'Other',
    quantity TEXT DEFAULT '',
    checked INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed initial food data
const existingFoods = db.query('SELECT COUNT(*) as count FROM foods').get() as { count: number };
if (existingFoods.count === 0) {
  const foods = [
    ['Apple', 95, 0.5, 25, 0.3, 4.4, 19, 'Fruits', '1 medium (182g)'],
    ['Banana', 105, 1.3, 27, 0.4, 3.1, 14, 'Fruits', '1 medium (118g)'],
    ['Chicken Breast', 165, 31, 0, 3.6, 0, 0, 'Proteins', '100g'],
    ['Salmon', 208, 20, 0, 13, 0, 0, 'Proteins', '100g'],
    ['Brown Rice', 216, 5, 45, 1.8, 3.5, 0.7, 'Grains', '1 cup cooked (195g)'],
    ['Broccoli', 55, 3.7, 11, 0.6, 5.1, 2.2, 'Vegetables', '1 cup chopped (91g)'],
    ['Avocado', 234, 2.9, 12, 21, 10, 0.7, 'Fruits', '1/2 avocado (100g)'],
    ['Egg', 78, 6, 0.6, 5, 0, 0.6, 'Proteins', '1 large (50g)'],
    ['Spinach', 7, 0.9, 1.1, 0.1, 0.7, 0.1, 'Vegetables', '1 cup raw (30g)'],
    ['Almonds', 164, 6, 6, 14, 3.5, 1.2, 'Nuts & Seeds', '1 oz (28g)'],
    ['Greek Yogurt', 100, 17, 6, 0.7, 0, 4.1, 'Dairy', '170g'],
    ['Sweet Potato', 103, 2.3, 24, 0.1, 3.8, 5, 'Vegetables', '1 medium (114g)'],
    ['Oatmeal', 166, 6, 28, 3.6, 4, 1, 'Grains', '1 cup cooked (234g)'],
    ['Orange', 62, 1.2, 15, 0.2, 3.1, 12, 'Fruits', '1 medium (131g)'],
    ['Quinoa', 222, 8, 39, 3.6, 5, 0.9, 'Grains', '1 cup cooked (185g)'],
  ];
  const insert = db.prepare('INSERT INTO foods (name, calories, protein, carbs, fat, fiber, sugar, category, serving_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const food of foods) insert.run(...food as any[]);
}

const app = new Hono();
app.use('/*', cors());

app.get('/', async () => {
  const file = Bun.file(`${import.meta.dir}/public/index.html`);
  return new Response(file);
});

// --- Foods ---
app.get('/api/foods', (c) => {
  const category = c.req.query('category');
  const search = c.req.query('search');
  let query = 'SELECT * FROM foods';
  const params: string[] = [];
  const conditions: string[] = [];
  if (category) { conditions.push('category = ?'); params.push(category); }
  if (search) { conditions.push('name LIKE ?'); params.push(`%${search}%`); }
  if (conditions.length) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY name';
  return c.json(db.query(query).all(...params));
});

app.get('/api/foods/:id', (c) => {
  const food = db.query('SELECT * FROM foods WHERE id = ?').get(c.req.param('id'));
  if (!food) return c.json({ error: 'Not found' }, 404);
  return c.json(food);
});

app.get('/api/categories', (c) => {
  const cats = db.query('SELECT DISTINCT category FROM foods ORDER BY category').all();
  return c.json((cats as any[]).map((r: any) => r.category));
});

// --- Favorites ---
app.get('/api/favorites', (c) => {
  return c.json(db.query('SELECT f.* FROM foods f JOIN favorites fav ON f.id = fav.food_id ORDER BY fav.created_at DESC').all());
});
app.post('/api/favorites/:foodId', (c) => {
  db.prepare('INSERT INTO favorites (food_id) VALUES (?)').run(c.req.param('foodId'));
  return c.json({ success: true });
});
app.delete('/api/favorites/:foodId', (c) => {
  db.prepare('DELETE FROM favorites WHERE food_id = ?').run(c.req.param('foodId'));
  return c.json({ success: true });
});

// --- Meal Plan ---
app.get('/api/meal-plan', (c) => {
  const week = c.req.query('week');
  if (!week) return c.json({ error: 'week required' }, 400);
  const meals = db.query(`
    SELECT mp.id, mp.day_of_week, mp.meal_type, mp.food_id, mp.custom_name,
           f.name as food_name, f.calories, f.category, f.protein, f.carbs, f.fat
    FROM meal_plan mp
    LEFT JOIN foods f ON mp.food_id = f.id
    WHERE mp.week_start = ?
  `).all(week);
  return c.json(meals);
});

app.post('/api/meal-plan', async (c) => {
  const { week_start, day_of_week, meal_type, food_id, custom_name } = await c.req.json();
  db.prepare('DELETE FROM meal_plan WHERE week_start = ? AND day_of_week = ? AND meal_type = ?')
    .run(week_start, day_of_week, meal_type);
  if (food_id != null || custom_name) {
    db.prepare('INSERT INTO meal_plan (week_start, day_of_week, meal_type, food_id, custom_name) VALUES (?, ?, ?, ?, ?)')
      .run(week_start, day_of_week, meal_type, food_id ?? null, custom_name ?? null);
  }
  return c.json({ success: true });
});

app.delete('/api/meal-plan/:id', (c) => {
  db.prepare('DELETE FROM meal_plan WHERE id = ?').run(c.req.param('id'));
  return c.json({ success: true });
});

// --- Shopping List ---
app.get('/api/shopping-list', (c) => {
  const week = c.req.query('week');
  if (!week) return c.json({ error: 'week required' }, 400);
  const planFoods = db.query(`
    SELECT DISTINCT f.id, f.name, f.category, f.serving_size, f.calories
    FROM meal_plan mp
    JOIN foods f ON mp.food_id = f.id
    WHERE mp.week_start = ?
    ORDER BY f.category, f.name
  `).all(week);
  const customItems = db.query('SELECT * FROM shopping_items WHERE week_start = ? ORDER BY created_at').all(week);
  return c.json({ planFoods, customItems });
});

app.post('/api/shopping-list', async (c) => {
  const { week_start, name, category, quantity } = await c.req.json();
  if (!name?.trim()) return c.json({ error: 'name required' }, 400);
  const result = db.prepare('INSERT INTO shopping_items (week_start, name, category, quantity) VALUES (?, ?, ?, ?)')
    .run(week_start, name.trim(), category || 'Other', quantity || '');
  return c.json({ id: result.lastInsertRowid, success: true });
});

app.patch('/api/shopping-list/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  if (body.checked !== undefined)
    db.prepare('UPDATE shopping_items SET checked = ? WHERE id = ?').run(body.checked ? 1 : 0, id);
  if (body.name !== undefined)
    db.prepare('UPDATE shopping_items SET name = ? WHERE id = ?').run(body.name, id);
  return c.json({ success: true });
});

app.delete('/api/shopping-list/:id', (c) => {
  db.prepare('DELETE FROM shopping_items WHERE id = ?').run(c.req.param('id'));
  return c.json({ success: true });
});

export default {
  port: process.env.PORT || 3000,
  fetch: app.fetch,
};
