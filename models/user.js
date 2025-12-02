import mongoose from "mongoose";

// USER SCHEMA
const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  role: { type: String, enum: ["employee", "HR", "admin"], default: "employee" },
  email: { type: String, required: true, unique: true },
  phone: { type: String },
  password: { type: String, required: true },
  basic_salary: {
    type: Number,
    default: 0,
  },
  hra: {
    type: Number, // HRA as percentage or fixed amount
    default: 0,
  },
  allowances: {
    type: Number, // Additional allowances
    default: 0,
  },
  working_days: {
    type: Number, // Working days in a month (default 26)
    default: 26,
  },
  date: { type: Date, default: Date.now },
}, { timestamps: true });

// ATTENDANCE SCHEMA
const attendensesSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  time_hours: {
    type: Number,
    required: true,
    min: 0,
    max: 24,
  },
  status: {
    type: String,
    enum: ["full-day", "half-day", "absent"],
    default: "full-day",
    required: true,
  },
  date: {
    type: Date,
    required: true,
    default: Date.now,
  },
}, { timestamps: true });

// PAYROLL RECORD SCHEMA - To track payroll distribution history
const PayrollRecordSchema = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  month: {
    type: String, // Format: YYYY-MM
    required: true,
  },
  year: {
    type: Number,
    required: true,
  },
  monthNumber: {
    type: Number,
    required: true,
  },
  grossSalary: {
    type: Number,
    required: true,
  },
  totalSalary: {
    type: Number,
    required: true,
  },
  taxDeduction: {
    type: Number,
    default: 0,
  },
  pfDeduction: {
    type: Number,
    required: true,
  },
  otherDeductions: {
    type: Number,
    default: 0,
  },
  netSalary: {
    type: Number,
    required: true,
  },
  fullDays: {
    type: Number,
    default: 0,
  },
  halfDays: {
    type: Number,
    default: 0,
  },
  attendanceDetails: [{
    date: Date,
    hours: Number,
    status: String,
  }],
  distributed: {
    type: Boolean,
    default: false,
  },
  distributedAt: {
    type: Date,
  },
  distributedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
}, { timestamps: true });

// Index for efficient queries
PayrollRecordSchema.index({ employeeId: 1, month: 1 });
PayrollRecordSchema.index({ month: 1 });

// EXPORT MODELS
export const User = mongoose.model("User", UserSchema);
export const Attendense = mongoose.model("Attendense", attendensesSchema);
export const PayrollRecord = mongoose.model("PayrollRecord", PayrollRecordSchema);
