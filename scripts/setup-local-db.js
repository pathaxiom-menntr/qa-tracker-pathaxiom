const { Client } = require("pg");

async function setup() {
  const client = new Client({
    connectionString: "postgres://postgres:postgres@localhost:5432/postgres",
  });

  try {
    await client.connect();
    console.log("Connected to local PostgreSQL server as 'postgres'.");

    // 1. Check & create role qa_user
    const roleRes = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'qa_user'");
    if (roleRes.rows.length === 0) {
      console.log("Creating user role 'qa_user'...");
      await client.query("CREATE ROLE qa_user WITH LOGIN PASSWORD 'qa_password' SUPERUSER");
      console.log("User role 'qa_user' created with password 'qa_password'.");
    } else {
      console.log("Role 'qa_user' already exists. Synchronizing password to 'qa_password'...");
      await client.query("ALTER ROLE qa_user WITH PASSWORD 'qa_password'");
    }

    // 2. Check & create database qa_tracker
    const dbRes = await client.query("SELECT 1 FROM pg_database WHERE datname = 'qa_tracker'");
    if (dbRes.rows.length === 0) {
      console.log("Creating database 'qa_tracker'...");
      await client.query("CREATE DATABASE qa_tracker OWNER qa_user");
      console.log("Database 'qa_tracker' created successfully.");
    } else {
      console.log("Database 'qa_tracker' already exists.");
      await client.query("ALTER DATABASE qa_tracker OWNER TO qa_user");
    }

    console.log("Local PostgreSQL configured successfully for qa_user / qa_tracker.");
  } catch (err) {
    console.error("Local DB setup error:", err.message);
    process.exit(1);
  } finally {
    await client.end().catch(() => {});
  }
}

setup();
