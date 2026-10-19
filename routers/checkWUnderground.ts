/* eslint-disable @typescript-eslint/no-misused-promises */
import express = require('express')
import PluvioData from '../models/pluvioData'

const routerCheckWUnderground = express.Router()

const STATION_ID = 'ICASTI60'

// Clave pública que usa la propia web de Weather Underground.
// Se puede sobreescribir con WUNDERGROUND_API_KEY si algún día deja de funcionar.
const API_KEY = process.env.WUNDERGROUND_API_KEY ?? '6532d6454b8aa370768e63d6ba5a832e'
const DAILY_SUMMARY_URL = `https://api.weather.com/v2/pws/dailysummary/1day?apiKey=${API_KEY}&stationId=${STATION_ID}&format=json&units=m`

interface DailySummary {
  obsTimeLocal?: string
  metric?: {
    precipTotal?: number
  }
}

interface DailySummaryResponse {
  summaries?: DailySummary[]
}

routerCheckWUnderground.get('/', async (req, res) => {
  try {
    const response = await fetch(DAILY_SUMMARY_URL, {
      signal: AbortSignal.timeout(15000)
    })

    if (!response.ok) {
      throw new Error(`Weather Underground respondió con HTTP ${response.status}`)
    }

    const payload = await response.json() as DailySummaryResponse
    const summary = payload.summaries?.[0]

    if (summary?.obsTimeLocal == null) {
      throw new Error('Weather Underground no devolvió datos de la estación')
    }

    const precipTotal = Number(summary.metric?.precipTotal)
    const litros = Number.isFinite(precipTotal) ? Number(precipTotal.toFixed(1)) : NaN
    console.log(`Wunderground ${STATION_ID} (${summary.obsTimeLocal}): precipTotal=${precipTotal} mm`)

    if (!Number.isFinite(litros) || litros <= 1) {
      console.log('Precipitación menor o igual a 1 mm, no se actualiza la base de datos')
      res.sendStatus(200)
      return
    }

    // Guardamos la fecha local de la estación a medianoche UTC, igual que /api/insert-data.
    const localDate = summary.obsTimeLocal.slice(0, 10)
    const fecha = new Date(`${localDate}T00:00:00.000Z`)

    if (Number.isNaN(fecha.getTime())) {
      throw new Error(`Fecha no válida devuelta por Weather Underground: ${summary.obsTimeLocal}`)
    }

    const updatedDocument = await PluvioData.findOneAndUpdate(
      { fecha },
      { $set: { litros } },
      { upsert: true, new: true }
    )

    console.log('Documento actualizado:', updatedDocument)
    res.sendStatus(200)
  } catch (error) {
    console.error('Error al consultar Weather Underground:', error)
    res.status(500).send('Error interno del servidor')
  }
})

module.exports = routerCheckWUnderground
