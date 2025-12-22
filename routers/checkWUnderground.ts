/* eslint-disable @typescript-eslint/no-misused-promises */
import express = require('express')
import puppeteer, { type Browser } from 'puppeteer'
import PluvioData from '../models/pluvioData'
import * as moment from 'moment-timezone'

const routerCheckWUnderground = express.Router()

routerCheckWUnderground.get('/', async (req, res) => {
  let browser: Browser | null = null
  try {
    browser = await puppeteer.launch({
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    })
    const page = await browser.newPage()

    // Aumentar timeout y cambiar estrategia de carga
    await page.goto('https://www.wunderground.com/dashboard/pws/ICASTI60', {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    })

    console.log('Página cargada, esperando selector...')

    // Esperar a que los datos se carguen (no solo el skeleton/placeholder)
    console.log('Esperando a que los datos de precipitación se carguen...')

    // Esperar hasta 45 segundos a que aparezca un valor real (no "--")
    try {
      await page.waitForFunction(() => {
        const weatherDataDivs = document.querySelectorAll('.weather__data')
        for (const div of weatherDataDivs) {
          const header = div.querySelector('.weather__header')
          const headerText = header?.textContent
          if (headerText?.includes('PRECIP ACCUM') === true) {
            const weatherText = div.querySelector('.weather__text')
            const noValue = weatherText?.querySelector('.wu-unit-no-value')
            // Si no hay elemento "no-value", significa que hay datos
            if (noValue == null) {
              const hasValue = weatherText?.querySelector('.wu-value-to, .wu-value')
              return hasValue !== null
            }
          }
        }
        return false
      }, { timeout: 45000 })
      console.log('Datos de precipitación cargados')
    } catch (error) {
      console.log('Timeout esperando datos reales, la estación puede no estar reportando')
    }

    // Obtener información de debug
    const debugInfo = await page.evaluate(() => {
      const weatherDataDivs = document.querySelectorAll('.weather__data')
      const headers: string[] = []

      for (let i = 0; i < weatherDataDivs.length; i++) {
        const div = weatherDataDivs[i]
        const header = div.querySelector('.weather__header')
        const headerText = header?.textContent?.trim() ?? 'NO_HEADER'
        headers.push(headerText)

        if (headerText?.includes('PRECIP ACCUM')) {
          const weatherText = div.querySelector('.weather__text')
          const noValue = weatherText?.querySelector('.wu-unit-no-value')

          // Si hay elemento "no-value", no hay datos disponibles
          if (noValue != null) {
            return {
              found: true,
              headerText,
              noDataAvailable: true,
              noValueText: noValue.textContent?.trim() ?? null,
              weatherTextHTML: weatherText?.innerHTML ?? null,
              finalValue: null
            }
          }

          // Buscar por ambas clases posibles: wu-value-to o wu-value
          const valueSpanTo = weatherText?.querySelector('.wu-value-to')
          const valueSpan = weatherText?.querySelector('.wu-value')

          return {
            found: true,
            headerText,
            noDataAvailable: false,
            valueSpanToText: valueSpanTo?.textContent?.trim() ?? null,
            valueSpanText: valueSpan?.textContent?.trim() ?? null,
            weatherTextHTML: weatherText?.innerHTML ?? null,
            finalValue: (valueSpanTo ?? valueSpan)?.textContent?.trim() ?? null
          }
        }
      }

      return {
        found: false,
        headers,
        totalDivs: weatherDataDivs.length
      }
    })

    console.log('Debug info:', JSON.stringify(debugInfo, null, 2))

    const precipAccumValue = (debugInfo.found && debugInfo.noDataAvailable === false) ? debugInfo.finalValue : null

    console.log('Valor de precipitación acumulada:', precipAccumValue)

    const depuredValue = parseFloat((parseFloat(precipAccumValue ?? '0') * 25.4).toFixed(1))

    if (depuredValue > 1) {
      const today = moment.tz('Europe/Madrid').startOf('day').toISOString()

      const filter = { fecha: new Date(today) }
      const update = { $set: { litros: depuredValue } }
      const options = { upsert: true, new: true }

      const updatedDocument = await PluvioData.findOneAndUpdate(filter, update, options)
      console.log('Documento actualizado:', updatedDocument)
      res.sendStatus(200)
    } else {
      console.log('El valor de precipitación acumulada es menor o igual a 1, no se actualiza/crea en la base de datos.')
      res.sendStatus(200)
    }
  } catch (error) {
    console.error('Error al realizar la petición:', error)
    res.status(500).send('Error interno del servidor')
  } finally {
    if (browser !== null) {
      await browser.close()
    }
  }
})

module.exports = routerCheckWUnderground
