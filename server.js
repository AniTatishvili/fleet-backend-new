const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Log all requests for debugging
app.use((req, res, next) => {
  console.log(`${req.method} ${req.path} - Body:`, req.body);
  next();
});

// MongoDB Connection
// Option 1: Local MongoDB
const MONGODB_URI = "mongodb://localhost:27017/fleet-tracker";

// Option 2: MongoDB Atlas (replace with your connection string)
// const MONGODB_URI = 'mongodb+srv://username:password@cluster.mongodb.net/fleet-tracker';

// Schemas
const locationSchema = new mongoose.Schema({
  driverId: { type: String, required: true, index: true },
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  speed: { type: Number, default: 0 },
  heading: { type: Number, default: 0 },
  accuracy: Number,
  altitude: Number,
  timestamp: { type: Date, default: Date.now, index: true },
});

const driverSchema = new mongoose.Schema({
  driverId: { type: String, required: true, unique: true },
  name: String,
  email: String,
  phone: String,
  password: String,
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

const managerSchema = new mongoose.Schema({
  managerId: { type: String, required: true, unique: true },
  name: String,
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  company: String,
  isSuperAdmin: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

const Location = mongoose.model("Location", locationSchema);
const Driver = mongoose.model("Driver", driverSchema);
const Manager = mongoose.model("Manager", managerSchema);

// Create default super admin on server start
async function createDefaultAdmin() {
  try {
    const existingAdmin = await Manager.findOne({ email: "admin@fleet.com" });

    if (!existingAdmin) {
      const hashedPassword = await bcrypt.hash("admin123", 10);

      const superAdmin = new Manager({
        managerId: "SUPER_ADMIN",
        name: "Super Administrator",
        email: "admin@fleet.com",
        password: hashedPassword,
        company: "Fleet Management System",
        isSuperAdmin: true,
        createdAt: new Date(),
      });

      await superAdmin.save();
      console.log("✅ Default super admin created: admin@fleet.com / admin123");
    } else {
      console.log("ℹ️  Super admin already exists");
    }
  } catch (error) {
    console.error("❌ Error creating default admin:", error);
  }
}

// Connect to MongoDB
mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log("✅ Connected to MongoDB");
    createDefaultAdmin(); // Create default admin after connection
  })
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// ============ AUTHENTICATION ROUTES ============

// Driver Registration
app.post("/api/auth/driver/register", async (req, res) => {
  try {
    console.log("👤 Driver registration:", req.body);

    const { phone, name, password } = req.body;

    // Validate required fields
    if (!phone || !name) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: phone and name",
      });
    }

    // Generate driverId from phone
    const driverId = `DRV_${phone}`;
    const email = `${phone}@fleet.com`;

    // Check if driver already exists
    const existingDriver = await Driver.findOne({
      $or: [{ driverId }, { phone }],
    });

    if (existingDriver) {
      return res.status(409).json({
        success: false,
        error: "Driver already exists with this phone number",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password || "1234", 10);

    // Create driver
    const driver = new Driver({
      driverId,
      name,
      email,
      phone,
      password: hashedPassword,
    });

    await driver.save();
    console.log("✅ Driver registered successfully");

    res.status(201).json({
      success: true,
      message: "Driver registered successfully",
      data: {
        id: driver.driverId,
        driverId: driver.driverId,
        name: driver.name,
        email: driver.email,
        phone: driver.phone,
        role: "driver",
      },
    });
  } catch (error) {
    console.error("❌ Error registering driver:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Driver Login
app.post("/api/auth/driver/login", async (req, res) => {
  try {
    console.log("🔐 Driver login attempt:", req.body);

    const { phone, password } = req.body;

    if (!phone) {
      return res.status(400).json({
        success: false,
        error: "Phone number is required",
      });
    }

    // Find driver by phone
    const driver = await Driver.findOne({ phone });
    if (!driver) {
      return res.status(401).json({
        success: false,
        error: "Invalid phone number",
      });
    }

    // Check password (allow empty password for auto-login)
    if (password && password.trim() !== "") {
      const isPasswordValid = await bcrypt.compare(password, driver.password);
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          error: "Invalid password",
        });
      }
    }

    console.log("✅ Driver login successful");

    res.json({
      success: true,
      message: "Login successful",
      data: {
        id: driver.driverId,
        driverId: driver.driverId,
        name: driver.name,
        email: driver.email,
        phone: driver.phone,
        role: "driver",
      },
    });
  } catch (error) {
    console.error("❌ Error during login:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Manager Login
app.post("/api/auth/manager/login", async (req, res) => {
  try {
    console.log("🔐 Manager login attempt:", req.body);

    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: "Email and password are required",
      });
    }

    // Find manager
    const manager = await Manager.findOne({ email });
    if (!manager) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password",
      });
    }

    // Check password
    const isPasswordValid = await bcrypt.compare(password, manager.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password",
      });
    }

    console.log("✅ Manager login successful");

    res.json({
      success: true,
      message: "Login successful",
      data: {
        id: manager.managerId,
        managerId: manager.managerId,
        name: manager.name,
        email: manager.email,
        company: manager.company,
        isSuperAdmin: manager.isSuperAdmin,
        role: "manager",
      },
    });
  } catch (error) {
    console.error("❌ Error during manager login:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// ============ MANAGER DASHBOARD ROUTES ============

// Get dashboard statistics
app.get("/api/manager/dashboard/stats", async (req, res) => {
  try {
    const totalDrivers = await Driver.countDocuments();
    const activeDrivers = await Driver.countDocuments({ isActive: true });
    const totalLocations = await Location.countDocuments();

    // Get locations from last 24 hours
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentLocations = await Location.countDocuments({
      timestamp: { $gte: twentyFourHoursAgo },
    });

    // Get active drivers (with locations in last 5 minutes)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const activeNowCount = await Location.distinct("driverId", {
      timestamp: { $gte: fiveMinutesAgo },
    });

    res.json({
      success: true,
      data: {
        totalDrivers,
        activeDrivers,
        inactiveDrivers: totalDrivers - activeDrivers,
        totalLocations,
        recentLocations,
        activeNow: activeNowCount.length,
        lastUpdated: new Date(),
      },
    });
  } catch (error) {
    console.error("❌ Error getting dashboard stats:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get active drivers with real-time locations (optimized for real-time updates)
app.get("/api/manager/active-drivers", async (req, res) => {
  try {
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);

    // Get drivers with locations in the last 15 minutes
    const activeDrivers = await Location.aggregate([
      {
        $match: {
          timestamp: { $gte: fifteenMinutesAgo },
        },
      },
      {
        $sort: { timestamp: -1 },
      },
      {
        $group: {
          _id: "$driverId",
          latestLocation: { $first: "$$ROOT" },
        },
      },
      {
        $lookup: {
          from: "drivers",
          localField: "_id",
          foreignField: "driverId",
          as: "driverInfo",
        },
      },
      {
        $unwind: "$driverInfo",
      },
      {
        $project: {
          driverId: "$_id",
          name: "$driverInfo.name",
          phone: "$driverInfo.phone",
          email: "$driverInfo.email",
          latitude: "$latestLocation.latitude",
          longitude: "$latestLocation.longitude",
          speed: "$latestLocation.speed",
          heading: "$latestLocation.heading",
          timestamp: "$latestLocation.timestamp",
          isOnline: {
            $gte: [
              "$latestLocation.timestamp",
              new Date(Date.now() - 5 * 60 * 1000),
            ],
          },
        },
      },
    ]);

    res.json({
      success: true,
      count: activeDrivers.length,
      data: activeDrivers,
    });
  } catch (error) {
    console.error("❌ Error getting active drivers:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get all drivers with latest location
app.get("/api/manager/drivers", async (req, res) => {
  try {
    const drivers = await Driver.find().sort({ createdAt: -1 });

    const driversWithLocations = await Promise.all(
      drivers.map(async (driver) => {
        const latestLocation = await Location.findOne({
          driverId: driver.driverId,
        })
          .sort({ timestamp: -1 })
          .limit(1);

        // Check if driver is active (location in last 5 minutes)
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        const isOnline =
          latestLocation && latestLocation.timestamp >= fiveMinutesAgo;

        return {
          ...driver.toObject(),
          latestLocation,
          isOnline,
          lastSeen: latestLocation?.timestamp,
        };
      })
    );

    res.json({
      success: true,
      count: driversWithLocations.length,
      data: driversWithLocations,
    });
  } catch (error) {
    console.error("❌ Error getting drivers:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get driver details with location history
app.get("/api/manager/drivers/:driverId", async (req, res) => {
  try {
    const { driverId } = req.params;
    const { hours = 24 } = req.query;

    const driver = await Driver.findOne({ driverId });
    if (!driver) {
      return res
        .status(404)
        .json({ success: false, error: "Driver not found" });
    }

    // Get locations from specified hours
    const timeAgo = new Date(Date.now() - hours * 60 * 60 * 1000);
    const locations = await Location.find({
      driverId,
      timestamp: { $gte: timeAgo },
    })
      .sort({ timestamp: -1 })
      .limit(1000);

    // Calculate statistics
    let totalDistance = 0;
    let maxSpeed = 0;
    let totalSpeed = 0;

    for (let i = 1; i < locations.length; i++) {
      const prev = locations[i - 1];
      const curr = locations[i];

      const distance = calculateDistance(
        prev.latitude,
        prev.longitude,
        curr.latitude,
        curr.longitude
      );
      totalDistance += distance;

      const speed = curr.speed || 0;
      if (speed > maxSpeed) maxSpeed = speed;
      totalSpeed += speed;
    }

    const avgSpeed = locations.length > 0 ? totalSpeed / locations.length : 0;
    const duration =
      locations.length > 1
        ? (locations[0].timestamp - locations[locations.length - 1].timestamp) /
          1000 /
          60
        : 0;

    res.json({
      success: true,
      data: {
        driver,
        locations: locations.slice(0, 500), // Limit for response
        statistics: {
          totalDistance: totalDistance.toFixed(2) + " km",
          maxSpeed: (maxSpeed * 3.6).toFixed(1) + " km/h",
          avgSpeed: (avgSpeed * 3.6).toFixed(1) + " km/h",
          locationsCount: locations.length,
          duration: Math.round(duration) + " minutes",
          startTime: locations[locations.length - 1]?.timestamp,
          endTime: locations[0]?.timestamp,
        },
      },
    });
  } catch (error) {
    console.error("❌ Error getting driver details:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get real-time locations for map
app.get("/api/manager/locations/realtime", async (req, res) => {
  try {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

    // Get latest location for each active driver
    const drivers = await Driver.find({ isActive: true });
    const realtimeLocations = [];

    for (const driver of drivers) {
      const location = await Location.findOne({
        driverId: driver.driverId,
        timestamp: { $gte: thirtyMinutesAgo },
      }).sort({ timestamp: -1 });

      if (location) {
        realtimeLocations.push({
          driver: {
            driverId: driver.driverId,
            name: driver.name,
            phone: driver.phone,
          },
          location: {
            latitude: location.latitude,
            longitude: location.longitude,
            speed: location.speed,
            heading: location.heading,
            timestamp: location.timestamp,
          },
        });
      }
    }

    res.json({
      success: true,
      count: realtimeLocations.length,
      data: realtimeLocations,
    });
  } catch (error) {
    console.error("❌ Error getting realtime locations:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============ SUPER ADMIN ROUTES ============

// Get all managers (super admin only)
app.get("/api/admin/managers", async (req, res) => {
  try {
    const managers = await Manager.find()
      .select("-password")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: managers.length,
      data: managers,
    });
  } catch (error) {
    console.error("❌ Error fetching managers:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Create new manager (super admin only)
app.post("/api/admin/managers", async (req, res) => {
  try {
    const { name, email, password, company } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: name, email, password",
      });
    }

    // Check if manager already exists
    const existingManager = await Manager.findOne({ email });
    if (existingManager) {
      return res.status(409).json({
        success: false,
        error: "Manager already exists with this email",
      });
    }

    // Generate manager ID
    const managerId = `MGR_${Date.now()}`;
    const hashedPassword = await bcrypt.hash(password, 10);

    const manager = new Manager({
      managerId,
      name,
      email,
      password: hashedPassword,
      company: company || "Unknown Company",
      isSuperAdmin: false,
    });

    await manager.save();

    res.status(201).json({
      success: true,
      message: "Manager created successfully",
      data: {
        managerId: manager.managerId,
        name: manager.name,
        email: manager.email,
        company: manager.company,
        isSuperAdmin: manager.isSuperAdmin,
      },
    });
  } catch (error) {
    console.error("❌ Error creating manager:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete manager (super admin only)
app.delete("/api/admin/managers/:managerId", async (req, res) => {
  try {
    const { managerId } = req.params;

    // Prevent deleting super admin
    if (managerId === "SUPER_ADMIN") {
      return res.status(400).json({
        success: false,
        error: "Cannot delete super admin account",
      });
    }

    const manager = await Manager.findOneAndDelete({ managerId });

    if (!manager) {
      return res.status(404).json({
        success: false,
        error: "Manager not found",
      });
    }

    res.json({
      success: true,
      message: "Manager deleted successfully",
    });
  } catch (error) {
    console.error("❌ Error deleting manager:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============ LOCATION ROUTES ============

// Health check
app.get("/", (req, res) => {
  res.json({
    status: "running",
    message: "Fleet Tracker API is running",
    timestamp: new Date(),
    version: "1.0.0",
  });
});

// Save location data from mobile app
app.post("/api/locations", async (req, res) => {
  try {
    console.log("📍 Received location:", req.body);

    const {
      driverId,
      latitude,
      longitude,
      speed,
      heading,
      accuracy,
      altitude,
      timestamp,
    } = req.body;

    // Validate required fields
    if (!driverId || latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: driverId, latitude, longitude",
      });
    }

    // Check if driver exists
    const driver = await Driver.findOne({ driverId });
    if (!driver) {
      return res.status(404).json({
        success: false,
        error: "Driver not found",
      });
    }

    const location = new Location({
      driverId,
      latitude,
      longitude,
      speed: speed || 0,
      heading: heading || 0,
      accuracy,
      altitude,
      timestamp: timestamp || new Date(),
    });

    await location.save();
    console.log(`✅ Location saved for driver ${driverId}`);

    res.status(201).json({
      success: true,
      message: "Location saved successfully",
      data: location,
    });
  } catch (error) {
    console.error("❌ Error saving location:", error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

// Batch save locations (for offline sync)
app.post("/api/locations/batch", async (req, res) => {
  try {
    const { locations } = req.body;
    console.log(`📍 Received ${locations?.length || 0} locations`);

    if (!locations || !Array.isArray(locations)) {
      return res.status(400).json({
        success: false,
        error: "Invalid locations data",
      });
    }

    const savedLocations = await Location.insertMany(locations);
    console.log(`✅ Saved ${savedLocations.length} locations`);

    res.status(201).json({
      success: true,
      message: `Saved ${savedLocations.length} locations`,
      count: savedLocations.length,
    });
  } catch (error) {
    console.error("❌ Error saving batch:", error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

// Get all locations for a specific driver
app.get("/api/locations/driver/:driverId", async (req, res) => {
  try {
    const { driverId } = req.params;
    const { startDate, endDate, limit } = req.query;

    let query = { driverId };

    if (startDate && endDate) {
      query.timestamp = {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      };
    }

    const locations = await Location.find(query)
      .sort({ timestamp: -1 })
      .limit(limit ? parseInt(limit) : 1000);

    res.json({
      success: true,
      count: locations.length,
      data: locations,
    });
  } catch (error) {
    console.error("❌ Error fetching locations:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Get latest location for all active drivers
app.get("/api/locations/latest", async (req, res) => {
  try {
    const drivers = await Driver.find({ isActive: true });
    const latestLocations = [];

    for (const driver of drivers) {
      const location = await Location.findOne({ driverId: driver.driverId })
        .sort({ timestamp: -1 })
        .limit(1);

      if (location) {
        latestLocations.push({
          driver: driver,
          location: location,
        });
      }
    }

    res.json({
      success: true,
      count: latestLocations.length,
      data: latestLocations,
    });
  } catch (error) {
    console.error("❌ Error fetching latest locations:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// ============ DRIVER MANAGEMENT ROUTES ============

// Create/Register a driver (legacy route - keep for compatibility)
app.post("/api/drivers", async (req, res) => {
  try {
    console.log("👤 Creating driver:", req.body);

    // Check if driver already exists
    let driver = await Driver.findOne({ driverId: req.body.driverId });

    if (driver) {
      console.log("ℹ️ Driver already exists");
      return res.json({
        success: true,
        message: "Driver already exists",
        data: driver,
      });
    }

    driver = new Driver(req.body);
    await driver.save();
    console.log("✅ Driver created");

    res.status(201).json({
      success: true,
      message: "Driver created",
      data: driver,
    });
  } catch (error) {
    console.error("❌ Error creating driver:", error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

// Get all drivers
app.get("/api/drivers", async (req, res) => {
  try {
    const drivers = await Driver.find().sort({ createdAt: -1 });
    res.json({
      success: true,
      count: drivers.length,
      data: drivers,
    });
  } catch (error) {
    console.error("❌ Error fetching drivers:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Get driver by ID
app.get("/api/drivers/:driverId", async (req, res) => {
  try {
    const driver = await Driver.findOne({ driverId: req.params.driverId });

    if (!driver) {
      return res.status(404).json({
        success: false,
        error: "Driver not found",
      });
    }

    res.json({
      success: true,
      data: driver,
    });
  } catch (error) {
    console.error("❌ Error fetching driver:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// ============ STATISTICS ROUTES ============

// Get trip statistics for a driver
app.get("/api/statistics/driver/:driverId", async (req, res) => {
  try {
    const { driverId } = req.params;
    const { startDate, endDate } = req.query;

    const query = { driverId };

    if (startDate && endDate) {
      query.timestamp = {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      };
    }

    const locations = await Location.find(query).sort({ timestamp: 1 });

    if (locations.length === 0) {
      return res.json({
        success: true,
        message: "No data available",
        data: {
          totalDistance: 0,
          maxSpeed: 0,
          avgSpeed: 0,
          totalTrips: 0,
          duration: 0,
        },
      });
    }

    // Calculate statistics
    let totalDistance = 0;
    let maxSpeed = 0;
    let totalSpeed = 0;

    for (let i = 1; i < locations.length; i++) {
      const prev = locations[i - 1];
      const curr = locations[i];

      // Calculate distance using Haversine formula
      const distance = calculateDistance(
        prev.latitude,
        prev.longitude,
        curr.latitude,
        curr.longitude
      );
      totalDistance += distance;

      const speed = curr.speed || 0;
      if (speed > maxSpeed) maxSpeed = speed;
      totalSpeed += speed;
    }

    const avgSpeed = locations.length > 0 ? totalSpeed / locations.length : 0;
    const duration =
      locations.length > 1
        ? (locations[locations.length - 1].timestamp - locations[0].timestamp) /
          1000 /
          60
        : 0;

    res.json({
      success: true,
      data: {
        totalDistance: totalDistance.toFixed(2) + " km",
        maxSpeed: (maxSpeed * 3.6).toFixed(2) + " km/h",
        avgSpeed: (avgSpeed * 3.6).toFixed(2) + " km/h",
        totalTrips: locations.length,
        duration: Math.round(duration) + " minutes",
        startTime: locations[0].timestamp,
        endTime: locations[locations.length - 1].timestamp,
      },
    });
  } catch (error) {
    console.error("❌ Error calculating statistics:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// ============ UTILITY ROUTES ============

// Delete old locations (cleanup)
app.delete("/api/locations/cleanup", async (req, res) => {
  try {
    const { days } = req.query;
    const daysAgo = parseInt(days) || 30;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysAgo);

    const result = await Location.deleteMany({
      timestamp: { $lt: cutoffDate },
    });

    console.log(`🗑️ Deleted ${result.deletedCount} old locations`);

    res.json({
      success: true,
      message: `Deleted ${result.deletedCount} locations older than ${daysAgo} days`,
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("❌ Error cleaning up:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Debug route to see all drivers
app.get("/api/debug/drivers", async (req, res) => {
  try {
    const drivers = await Driver.find().select("-password");
    console.log("📋 All drivers in database:", drivers);
    res.json({
      success: true,
      count: drivers.length,
      data: drivers,
    });
  } catch (error) {
    console.error("Debug error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Debug route to see all managers
app.get("/api/debug/managers", async (req, res) => {
  try {
    const managers = await Manager.find().select("-password");
    console.log("📋 All managers in database:", managers);
    res.json({
      success: true,
      count: managers.length,
      data: managers,
    });
  } catch (error) {
    console.error("Debug error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Debug route to see recent locations
app.get("/api/debug/locations", async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    const locations = await Location.find()
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .populate("driverId", "name phone");

    console.log(`📋 Last ${locations.length} locations:`, locations);
    res.json({
      success: true,
      count: locations.length,
      data: locations,
    });
  } catch (error) {
    console.error("Debug error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============ HELPER FUNCTIONS ============

// Haversine formula for distance calculation
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Error handling middleware
app.use((error, req, res, next) => {
  console.error("🚨 Unhandled error:", error);
  res.status(500).json({
    success: false,
    error: "Internal server error",
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Route not found",
  });
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 Fleet Tracker API running on port ${PORT}`);
  console.log(`📍 API URL: http://localhost:${PORT}`);
  console.log(`🌍 Network URL: http://YOUR_IP:${PORT}`);
  console.log("\n📋 Available Routes:");
  console.log(`   AUTH:`);
  console.log(`   POST /api/auth/driver/register`);
  console.log(`   POST /api/auth/driver/login`);
  console.log(`   POST /api/auth/manager/login`);
  console.log(`   MANAGER DASHBOARD:`);
  console.log(`   GET  /api/manager/dashboard/stats`);
  console.log(`   GET  /api/manager/active-drivers   ← NEW! Real-time drivers`);
  console.log(`   GET  /api/manager/drivers`);
  console.log(`   GET  /api/manager/drivers/:driverId`);
  console.log(`   GET  /api/manager/locations/realtime`);
  console.log(`   SUPER ADMIN:`);
  console.log(`   GET  /api/admin/managers`);
  console.log(`   POST /api/admin/managers`);
  console.log(`   DELETE /api/admin/managers/:managerId`);
  console.log(`   LOCATIONS:`);
  console.log(`   POST /api/locations`);
  console.log(`   GET  /api/locations/driver/:driverId`);
  console.log(`   GET  /api/locations/latest`);
  console.log(`   DRIVERS:`);
  console.log(`   GET  /api/drivers`);
  console.log(`   POST /api/drivers`);
  console.log("\n🔐 Default Super Admin:");
  console.log(`   Email: admin@fleet.com`);
  console.log(`   Password: admin123`);
  console.log("\n📱 Real-time Features:");
  console.log(`   • Active drivers updates every 10s`);
  console.log(`   • Online status: 5-minute threshold`);
  console.log(`   • Real-time location tracking`);
  console.log(`   • Live map updates\n`);
});
