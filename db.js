import mysql from "mysql2";
import dotenv from "dotenv";

dotenv.config();

const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
});

// Optional: test connection once
db.getConnection((err, connection) => {
  if (err) {
    console.error("❌ MySQL Pool connection failed:", err.message);
  } else {
    console.log("✅ MySQL Pool connected:", process.env.DB_NAME);
    connection.release();
  }
});

export default db;
