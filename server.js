import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// --- CONFIGURACIÓN ---
const app = express();
const PORT = 3000;
const SECRET_KEY = 'galactic_federation_key_999';

app.use(cors());
app.use(express.json());

// --- BASE DE DATOS (EN MEMORIA) ---
let mongoServer;

const connectDB = async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
  console.log("🪐 Base de datos Galáctica conectada.");
  await seedDatabase();
};

// --- MODELOS ---
const UserSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, required: true },
  role: { type: String, enum: ['commander', 'pilot'], default: 'pilot' }, // ROLES
  credits: { type: Number, default: 1000 }
});

const CargoSchema = new mongoose.Schema({
  code: { type: String, required: true },
  description: { type: String, required: true },
  origin: { type: String, required: true },
  destination: { type: String, required: true },
  value: { type: Number, required: true },
  status: { type: String, enum: ['Disponible', 'En ruta', 'Entregado'], default: 'Disponible' }
});

const User = mongoose.model('User', UserSchema);
const Cargo = mongoose.model('Cargo', CargoSchema);

// --- SEED (DATOS INICIALES) ---
const seedDatabase = async () => {
  const count = await User.countDocuments();
  if (count === 0) {
    const hashedPassword = await bcrypt.hash('1234', 10);

    // 1. Usuarios
    await User.create([
      { email: 'admin@galaxy.com', password: hashedPassword, name: 'Cmdr. Shepard', role: 'commander', credits: 999999 },
      { email: 'han@solo.com', password: hashedPassword, name: 'Han Solo', role: 'pilot', credits: 50 }
    ]);

    // 2. Cargas
    await Cargo.create([
      { code: 'CRGO-001', description: 'Cristales Kyber', origin: 'Ilum', destination: 'Coruscant', value: 5000 },
      { code: 'CRGO-002', description: 'Especias', origin: 'Kessel', destination: 'Tatooine', value: 12000 },
      { code: 'CRGO-003', description: 'Droides Astromecánicos', origin: 'Naboo', destination: 'Hoth', value: 3000 },
      { code: 'CRGO-004', description: 'Planos de la Estrella', origin: 'Scarif', destination: 'Yavin 4', value: 0 } // Valor incalculable
    ]);

    console.log("🌱 Datos sembrados: admin@galaxy.com (commander) y han@solo.com (pilot). Pass: 1234");
  }
};

// --- MIDDLEWARES ---

// 1. Simulación de Latencia (Para probar Spinners en Angular)
app.use((req, res, next) => {
  const latency = Math.floor(Math.random() * 800) + 200; // 200ms a 1000ms
  setTimeout(next, latency);
});

// 2. Autenticación JWT
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ message: 'Acceso denegado. Token requerido.' });

  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ message: 'Token inválido o expirado.' });
    req.user = user;
    next();
  });
};

// 3. Autorización de Rol (Solo Commander)
const authorizeCommander = (req, res, next) => {
  if (req.user.role !== 'commander') {
    return res.status(403).json({ message: 'Acceso restringido. Se requiere rango de Comandante.' });
  }
  next();
};


// --- RUTAS PÚBLICAS ---

// GET /news - Noticias (No requiere auth)
app.get('/news', (req, res) => {
  res.json([
    { title: 'Bloqueo en Naboo', content: 'La Federación de Comercio ha bloqueado el planeta.', date: new Date() },
    { title: 'Carreras de Vainas', content: 'Se anuncia el gran torneo de Boonta Eve.', date: new Date() }
  ]);
});

// POST /auth/register
app.post('/auth/register', async (req, res) => {
  const { email, password, name } = req.body;
  try {
    if (await User.findOne({ email })) return res.status(400).json({ message: 'El piloto ya existe.' });
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await User.create({ email, password: hashedPassword, name, role: 'pilot' });
    
    // Generar Token
    const payload = { id: newUser._id, email: newUser.email, name: newUser.name, role: newUser.role };
    const token = jwt.sign(payload, SECRET_KEY, { expiresIn: '1h' });
    
    res.status(201).json({ token, user: payload });
  } catch (error) {
    res.status(500).json({ message: 'Error en el registro.' });
  }
});

// POST /auth/login
app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Credenciales incorrectas.' });
  }

  const payload = { id: user._id, email: user.email, name: user.name, role: user.role };
  const token = jwt.sign(payload, SECRET_KEY, { expiresIn: '1h' });

  res.json({ token, user: payload });
});

// GET /auth/check-status - Verificar Token (Para F5 o Init de Angular)
app.get('/auth/check-status', authenticateToken, async (req, res) => {
  // Si pasa el middleware authenticateToken, el token es válido
  // Devolvemos los datos del usuario actualizados
  const user = await User.findById(req.user.id);
  if (!user) return res.status(401).json({ message: 'Usuario no encontrado.' });

  res.json({
    token: req.headers['authorization'].split(' ')[1], // Devolvemos el mismo token (o podríamos refrescarlo)
    user: { id: user._id, email: user.email, name: user.name, role: user.role }
  });
});


// --- RUTAS PROTEGIDAS (Cualquier Piloto) ---

// GET /cargo - Listar cargas
app.get('/cargo', authenticateToken, async (req, res) => {
  const cargos = await Cargo.find();
  res.json(cargos);
});

// POST /cargo - Crear carga (Cualquiera puede publicar un trabajo)
app.post('/cargo', authenticateToken, async (req, res) => {
  try {
    const newCargo = await Cargo.create(req.body);
    res.status(201).json(newCargo);
  } catch (error) {
    res.status(400).json({ message: 'Datos de carga inválidos.' });
  }
});


// --- RUTAS DE ADMIN (Solo Commander) ---

// DELETE /cargo/:id - Eliminar carga
app.delete('/cargo/:id', authenticateToken, authorizeCommander, async (req, res) => {
  try {
    await Cargo.findByIdAndDelete(req.params.id);
    res.json({ message: 'Carga eliminada del registro galáctico.' });
  } catch (error) {
    res.status(500).json({ message: 'Error eliminando carga.' });
  }
});

// --- INICIAR SERVIDOR ---
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Galactic API corriendo en http://localhost:${PORT}`);
  });
});