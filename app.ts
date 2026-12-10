/* eslint-disable @typescript-eslint/no-var-requires */
import { connectDB } from './db'
import express = require('express')
import cors = require('cors')

const app = express()

const PUERTO = process.env.PORT ?? 4000

app.listen(PUERTO, () => { console.log(`Servidor escuchando en puerto ${PUERTO}...`) })
void connectDB()

// CORS global - aplica a TODAS las respuestas incluyendo 404/500
app.use(cors({
  origin: 'https://domindez.github.io',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Pluvio-Clave'],
  optionsSuccessStatus: 200
}))

app.use(express.urlencoded({ extended: true }))
app.use(express.json())

const routerTest = require('./routers/getData')
app.use('/api/get-data', routerTest)

const routerCheckWUnderground = require('./routers/checkWUnderground')
app.use('/api/check-wunderground', routerCheckWUnderground)

const routerInsertData = require('./routers/insertData')
app.use('/api/insert-data', routerInsertData)

// Manejo de 404 con CORS
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' })
})

// Manejo de errores global con CORS
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err)
  res.status(500).json({ error: 'Error interno del servidor' })
})
