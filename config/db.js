const mongoose = require('mongoose');
// Returns true if connected. Never exits: seeded language content and guest
// progress work without a DB; Mongo only adds durable progress/auth.
exports.connectDB = async () => {
    if (!process.env.MONGO_URI) {
        console.warn('MONGO_URI not set - running without DB (seeded content + guest progress only)');
        return false;
    }
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('MongoDB connected successfully');
        return true;
    } catch (error) {
        console.error('MongoDB connection failed (continuing without DB):', error.message);
        return false;
    }
};
