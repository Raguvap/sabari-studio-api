import mongoose from 'mongoose';

const cacheKey = '__sabariStudioMongo';
const cache = globalThis[cacheKey] || { connectionPromise: null };
globalThis[cacheKey] = cache;

export default async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured.');
  if (mongoose.connection.readyState === 2 && cache.connectionPromise) {
    await cache.connectionPromise;
    return mongoose.connection;
  }

  const pending = mongoose.connect(process.env.MONGODB_URI, {
    bufferCommands: false,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
  }).then(() => mongoose.connection).catch((error) => {
    if (cache.connectionPromise === pending) cache.connectionPromise = null;
    throw error;
  });
  cache.connectionPromise = pending;
  return pending;
}
