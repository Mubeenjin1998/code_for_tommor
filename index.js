import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import { User, Attendense, PayrollRecord } from './models/user.js'

dotenv.config()

export const app = express()
app.use(cors())
app.use(cookieParser())
app.use(express.json())

// ====================================== MONGOOSE CONNECTION =============================
const connectMongo = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URL)
    console.log('Connected to MongoDB')
  } catch (error) {
    console.log('MongoDB connection error:', error)
  }
}

connectMongo()

// ====================================== MIDDLEWARE ======================================
const authenticate = async (req, res, next) => {
  try {
    const token = req.cookies.codefor_tommorw

    if (!token) {
      return res.status(401).json({
        message: 'Token not provided'
      })
    }

    const decode = jwt.verify(token, process.env.JWT_SECRET)
    req.user = decode
    next()

  } catch (error) {
    console.log('Authentication error:', error)
    res.status(401).json({
      message: 'Unauthorized'
    })
  }
}

const authorize = (roles = []) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    next();
  };
};

// Helper function to allow HR/Admin or self-view
const authorizeSelfOrAdmin = () => {
  return (req, res, next) => {
    const userId = req.params.id || req.params.employeeId;
    const userRole = req.user.role;
    
    if (['HR', 'admin'].includes(userRole)) {
      return next();
    }
    
    // Allow employees to view their own data
    if (req.user.userId === userId) {
      return next();
    }
    
    return res.status(403).json({ message: "Forbidden" });
  };
};

// ====================================== TAX SLAB CALCULATION =============================
const calculateTax = (annualIncome) => {
  // Custom tax slab (Indian tax system example)
  // You can modify these slabs as per your requirements
  let tax = 0;
  
  if (annualIncome <= 250000) {
    tax = 0;
  } else if (annualIncome <= 500000) {
    tax = (annualIncome - 250000) * 0.05;
  } else if (annualIncome <= 1000000) {
    tax = 12500 + (annualIncome - 500000) * 0.20;
  } else {
    tax = 112500 + (annualIncome - 1000000) * 0.30;
  }
  
  return tax;
};

// ====================================== SALARY CALCULATION HELPERS =============================
const calculateSalary = async (employeeId, month, year) => {
  // Parse month string (YYYY-MM) or use provided year
  let targetYear = year;
  let targetMonth = null;
  
  if (month) {
    const [y, m] = month.split('-').map(Number);
    targetYear = y;
    targetMonth = m;
  } else {
    const now = new Date();
    targetYear = now.getFullYear();
    targetMonth = now.getMonth() + 1;
  }

  // Get employee details
  const employee = await User.findById(employeeId);
  if (!employee) {
    throw new Error('Employee not found');
  }

  // Get attendance for the month
  const startDate = new Date(targetYear, targetMonth - 1, 1);
  const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59);

  const attendance = await Attendense.find({
    userId: employeeId,
    date: {
      $gte: startDate,
      $lte: endDate
    }
  });

  // Calculate full days and half days
  let fullDays = 0;
  let halfDays = 0;
  const attendanceDetails = [];

  attendance.forEach(record => {
    attendanceDetails.push({
      date: record.date,
      hours: record.time_hours,
      status: record.status
    });

    if (record.status === 'full-day') {
      fullDays++;
    } else if (record.status === 'half-day') {
      halfDays++;
    }
  });

  // Calculate HRA (if HRA is percentage, calculate it; if fixed, use as is)
  let hraAmount = employee.hra;
  if (employee.hra > 0 && employee.hra <= 100) {
    // Assume it's a percentage
    hraAmount = (employee.basic_salary * employee.hra) / 100;
  }

  // Formula 1: Gross Salary = Basic Salary + HRA + Allowances
  const grossSalary = employee.basic_salary + hraAmount + (employee.allowances || 0);

  // Formula 2: Tax Deduction (calculate annual tax, then monthly)
  const annualIncome = employee.basic_salary * 12;
  const annualTax = calculateTax(annualIncome);
  const taxDeduction = annualTax / 12;

  // Formula 3: PF Deduction = 12% of Basic Salary
  const pfDeduction = (employee.basic_salary * 12) / 100;

  // Formula 4: Daily Wage = Gross Salary / Working Days
  const workingDays = employee.working_days || 26;
  const dailyWage = grossSalary / workingDays;

  // Formula 5: Full Day Salary = Daily Wage
  const fullDaySalary = dailyWage;

  // Formula 6: Half Day Salary = Daily Wage / 2
  const halfDaySalary = dailyWage / 2;

  // Formula 7: Total Salary = (Full Days × Full Day Salary) + (Half Days × Half Day Salary)
  const totalSalary = (fullDays * fullDaySalary) + (halfDays * halfDaySalary);

  // Formula 8: Net Salary = Total Salary - Tax - PF - Other Deductions
  const otherDeductions = 0; // Add other deductions here if needed
  const netSalary = totalSalary - taxDeduction - pfDeduction - otherDeductions;

  return {
    employee: {
      _id: employee._id,
      name: employee.name,
      email: employee.email
    },
    month: `${targetYear}-${String(targetMonth).padStart(2, '0')}`,
    year: targetYear,
    monthNumber: targetMonth,
    basicSalary: employee.basic_salary,
    hra: hraAmount,
    allowances: employee.allowances || 0,
    grossSalary,
    taxDeduction,
    pfDeduction,
    dailyWage,
    fullDaySalary,
    halfDaySalary,
    fullDays,
    halfDays,
    totalSalary,
    otherDeductions,
    netSalary,
    workingDays,
    attendanceDetails
  };
};

console.log(process.env.MONGO_URL)
// ====================================== AUTHENTICATION ROUTES =============================

// Register (for initial setup - can be removed in production)
app.post('/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body
    const user = await User.findOne({ email })

    if (user) {
      return res.status(400).json({ message: 'User already exists' })
    }

    const salt = await bcrypt.genSalt(10)
    const hashedPassword = await bcrypt.hash(password, salt)

    const newUser = await User.create({
      name,
      email,
      password: hashedPassword,
      role: role || 'employee'
    })
    
    res.status(201).json({
      _id: newUser._id,
      name: newUser.name,
      email: newUser.email,
      role: newUser.role
    })
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
})

// POST /auth/login
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    const findUser = await User.findOne({ email });
    if (!findUser) {
      return res.status(400).json({ message: "User does not exist" });
    }

    const isMatch = await bcrypt.compare(password, findUser.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // CREATE TOKEN
    const token = jwt.sign(
      { userId: findUser._id, role: findUser.role },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    // SET COOKIE
    res.cookie("codefor_tommorw", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "Strict",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      _id: findUser._id,
      name: findUser.name,
      email: findUser.email,
      role: findUser.role,
      token:token
    });

  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: error.message });
  }
});

// POST /auth/logout
app.post('/auth/logout', authenticate, async (req, res) => {
  try {
    res.clearCookie("codefor_tommorw", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "Strict",
    });

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

// ====================================== EMPLOYEE MANAGEMENT ROUTES =============================

// POST /employees
app.post('/employees', authenticate, authorize(['HR', 'admin']), async (req, res) => {
  try {
    const { name, email, password, basic_salary, hra, allowances, working_days } = req.body;
    
    const user = await User.findOne({ email });

    if (user) {
      // Update existing user
      user.basic_salary = basic_salary || user.basic_salary;
      user.hra = hra !== undefined ? hra : user.hra;
      user.allowances = allowances !== undefined ? allowances : user.allowances;
      user.working_days = working_days || user.working_days || 26;
      await user.save();

      return res.status(200).json({
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          basic_salary: user.basic_salary,
          hra: user.hra,
          allowances: user.allowances,
          working_days: user.working_days
        },
        message: 'Employee updated'
      });
    }

    // Create new employee
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = await User.create({
      name,
      email,
      password: hashedPassword,
      role: "employee",
      basic_salary: basic_salary || 0,
      hra: hra || 0,
      allowances: allowances || 0,
      working_days: working_days || 26
    });

    res.status(201).json({
      _id: newUser._id,
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
      basic_salary: newUser.basic_salary,
      hra: newUser.hra,
      allowances: newUser.allowances,
      working_days: newUser.working_days
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /employees
app.get('/employees', authenticate, authorize(['HR', 'admin']), async (req, res) => {
  try {
    const employees = await User.find({ role: "employee" }).select('-password');
    res.status(200).json(employees);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});

// GET /employees/:id
app.get('/employees/:id', authenticate, authorizeSelfOrAdmin(), async (req, res) => {
  try {
    const userId = req.params.id;
    const employee = await User.findById(userId).select('-password');
    
    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }
    
    res.status(200).json(employee);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});

// ====================================== ATTENDANCE ROUTES =============================


app.post('/attendance/mark',authenticate,authorize(['employee']), async (req, res) => { 

  try{
    const employeeId = req.user.userId
    const { time_hours,date} = req.body

    let status = 'absent'

    if(time_hours > 0){
      if(time_hours >= 8){
        status = 'full-day'
      }else if(time_hours >= 4){
        status = 'half-day'

      }else{
        status = 'absent'
      }

    }

  //===================================check data======================

  const dateobject = date ? new Date(date): new Date()
  const startDate = new Date(dateobject.setHours(0, 0, 0, 0))
  const endDate = new Date(dateobject.setHours(23, 59, 59, 999))

  const findattendance = await Attendense.findOne({

    userId: employeeId,
    date: {
      $gte: startDate,
      $lte: endDate
    }
  })

  if(findattendance){
    findattendance.time_hours = time_hours
    findattendance.status = status
    findattendance.date = dateobject
    await findattendance.save()
    return res.status(200).json({
      message: 'Attendance updated successfully',
      attendance: findattendance
    })
  }

  const creteattendanse = await Attendense.create({
    userId: employeeId,
    time_hours,
    status,
    date: dateobject
  })

  return res.status(201).json({
    message: 'Attendance marked successfully',
    attendance: creteattendanse
  })

}catch(error){
    console.log(error)
    return res.status(500).json({ message: error.message })

  }


 })
  


 const calculateSalaryAgg = async (employeeId, month = null) => {
   const matchStage = employeeId
     ? { _id: new mongoose.Types.ObjectId(employeeId) }
     : { role: 'employee' };
 
   const pipeline = [
     { $match: matchStage },
     {
       $lookup: {
         from: 'attendenses',
         localField: '_id',
         foreignField: 'userId',
         as: 'attendances',
       },
     },
   ];
 
   // Optional month filter on attendances
   if (month) {
     const [y, m] = month.split('-').map(Number);
     const start = new Date(y, m - 1, 1);
     const end = new Date(y, m, 0, 23, 59, 59, 999);
 
     pipeline.push({
       $addFields: {
         attendances: {
           $filter: {
             input: '$attendances',
             as: 'att',
             cond: {
               $and: [
                 { $gte: ['$$att.date', start] },
                 { $lte: ['$$att.date', end] },
               ],
             },
           },
         },
       },
     });
   }
 
   pipeline.push({
     $addFields: {
       totalHours: { $sum: '$attendances.time_hours' },
       totalDays: { $size: '$attendances' },
       totalHalfDays: {
         $size: {
           $filter: {
             input: '$attendances',
             as: 'att',
             cond: { $eq: ['$$att.status', 'half-day'] },
           },
         },
       },
       totalFullDays: {
         $size: {
           $filter: {
             input: '$attendances',
             as: 'att',
             cond: { $eq: ['$$att.status', 'full-day'] },
           },
         },
       },
     },
   });
 
   return User.aggregate(pipeline);
 };
// POST /salary/calculate
app.post('/salary/calculate', authenticate, authorize(['HR', 'admin']), async (req, res) => {
  try {
    const { employeeId, month } = req.body;

    if (!employeeId) {
      return res.status(400).json({ message: 'Employee ID is required' });
    }

    const salaryData = await calculateSalary(employeeId, month, null);
    res.status(200).json(salaryData);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});

// GET /salary/:employeeId?month=YYYY-MM
app.get('/salary/:employeeId', authenticate, authorizeSelfOrAdmin(), async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { month } = req.query;

    const salaryData = await calculateSalary(employeeId, month, null);
    res.status(200).json(salaryData);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});














//==========================================================================================



// ====================================== ROOT ROUTE =============================
app.get('/', (req, res) => {
  res.json({ 
    message: 'Payroll Management API',
    version: '1.0.0',
    endpoints: {
      auth: ['/auth/login', '/auth/logout'],
      employees: ['POST /employees', 'GET /employees', 'GET /employees/:id'],
      attendance: ['POST /attendance/mark'],
      salary: ['POST /salary/calculate', 'GET /salary/:employeeId'],
      payroll: ['POST /payroll/distribute', 'GET /payroll/history']
    }
  });
});

// ====================================== START SERVER =============================
app.listen(process.env.PORT || 5000, () => {
  console.log(`Server is running on port ${process.env.PORT || 5000}`);
})
