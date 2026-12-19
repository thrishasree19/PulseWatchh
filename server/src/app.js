'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const monitorRoutes = require('./routes/monitorRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

/**
 * Configured PulseWatch Express application instance.
 * @type {import('express').Express}
 */
const app = express();

// Security headers and CORS configuration
app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_URL || '*',
  })
);

// Parse JSON request bodies with strict size limit
app.use(express.json({ limit: '100kb' }));

// Request logging outside of automated test runs
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Mount API routes
app.use('/api', monitorRoutes);

// Terminal 404 and fail-closed error handlers
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
