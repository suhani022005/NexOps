import app from './app.js'
import { connectToDatabase } from './config/database.js'
import { env } from './config/env.js'

try {
  await connectToDatabase()
} catch (error) {
  console.error(
    `Unable to connect to MongoDB at the configured URI: ${error.message}`,
  )
  process.exit(1)
}

app.listen(env.PORT, () => {
  console.log(`NexOps API listening on http://localhost:${env.PORT}`)
})
