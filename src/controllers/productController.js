const db = require('../config/db');

// Obtener productos activos (público) con filtros
const getActiveProducts = async (req, res) => {
  const { category_id, search, sortBy = 'created_at', order = 'desc' } = req.query;
  let query = `
    SELECT p.*, 
           json_agg(DISTINCT jsonb_build_object(
             'id', pi.id,
             'image_url', pi.image_url,
             'is_main', pi.is_main
           )) FILTER (WHERE pi.id IS NOT NULL) as product_images,
           to_json(c) as category
    FROM products p
    LEFT JOIN product_images pi ON p.id = pi.product_id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.is_active = true
  `;
  const params = [];
  let paramIndex = 1;

  if (category_id) {
    query += ` AND p.category_id = $${paramIndex}`;
    params.push(category_id);
    paramIndex++;
  }
  if (search) {
    query += ` AND p.name ILIKE $${paramIndex}`;
    params.push(`%${search}%`);
    paramIndex++;
  }

  query += ` GROUP BY p.id, c.id ORDER BY p.${sortBy} ${order}`;

  try {
    const { rows } = await db.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
};

// Obtener todos los productos (admin)
const getAllProducts = async (req, res) => {
  try {
    const { rows } = await db.query(`
      SELECT p.*, 
             json_agg(DISTINCT jsonb_build_object(
               'id', pi.id,
               'image_url', pi.image_url,
               'is_main', pi.is_main
             )) FILTER (WHERE pi.id IS NOT NULL) as product_images,
             to_json(c) as category
      FROM products p
      LEFT JOIN product_images pi ON p.id = pi.product_id
      LEFT JOIN categories c ON p.category_id = c.id
      GROUP BY p.id, c.id
      ORDER BY p.created_at DESC
    `);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
};

// Obtener un producto por ID (público)
const getProductById = async (req, res) => {
  const { id } = req.params;
  try {
    const { rows } = await db.query(`
      SELECT p.*, 
             json_agg(DISTINCT jsonb_build_object(
               'id', pi.id,
               'image_url', pi.image_url,
               'is_main', pi.is_main
             )) FILTER (WHERE pi.id IS NOT NULL) as product_images,
             to_json(c) as category,
             (SELECT json_agg(pv) FROM product_variants pv WHERE pv.product_id = p.id AND pv.is_active = true) as variants
      FROM products p
      LEFT JOIN product_images pi ON p.id = pi.product_id
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.id = $1
      GROUP BY p.id, c.id
    `, [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json(rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener producto' });
  }
};

// Crear producto (admin)
const createProduct = async (req, res) => {
  const {
    name, description, price, stock, category_id,
    is_active, is_featured, power_rms, impedance, sensitivity
  } = req.body;
  try {
    const { rows } = await db.query(`
      INSERT INTO products 
        (name, description, price, stock, category_id, is_active, is_featured, power_rms, impedance, sensitivity)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `, [name, description, price, stock, category_id, is_active, is_featured, power_rms, impedance, sensitivity]);
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al crear producto' });
  }
};

// Actualizar producto (admin)
const updateProduct = async (req, res) => {
  const { id } = req.params;
  const {
    name, description, price, stock, category_id,
    is_active, is_featured, power_rms, impedance, sensitivity
  } = req.body;
  try {
    const { rows } = await db.query(`
      UPDATE products SET
        name = $1, description = $2, price = $3, stock = $4,
        category_id = $5, is_active = $6, is_featured = $7,
        power_rms = $8, impedance = $9, sensitivity = $10
      WHERE id = $11
      RETURNING *
    `, [name, description, price, stock, category_id, is_active, is_featured, power_rms, impedance, sensitivity, id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json(rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al actualizar producto' });
  }
};

// Eliminar producto (admin)
const deleteProduct = async (req, res) => {
  const { id } = req.params;
  try {
    // Las imágenes y variantes se borran en cascada si la FK tiene ON DELETE CASCADE
    const { rowCount } = await db.query('DELETE FROM products WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json({ message: 'Producto eliminado' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al eliminar producto' });
  }
};

// Agregar imagen a producto (admin)
const addProductImage = async (req, res) => {
  const { product_id, image_url, is_main, order_index } = req.body;
  try {
    if (is_main) {
      // Quitar is_main de otras imágenes del mismo producto
      await db.query('UPDATE product_images SET is_main = false WHERE product_id = $1', [product_id]);
    }
    const { rows } = await db.query(
      'INSERT INTO product_images (product_id, image_url, is_main, order_index) VALUES ($1, $2, $3, $4) RETURNING *',
      [product_id, image_url, is_main, order_index]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al agregar imagen' });
  }
};

// Eliminar imagen de producto
const deleteProductImage = async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM product_images WHERE id = $1', [id]);
    res.json({ message: 'Imagen eliminada' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al eliminar imagen' });
  }
};

module.exports = {
  getActiveProducts,
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  addProductImage,
  deleteProductImage,
};