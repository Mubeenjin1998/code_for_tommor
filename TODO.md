# TODO: Complete HR & Payroll Management System

## ✅ COMPLETED TASKS

- [x] Update User schema with allowances, working_days, timestamps
- [x] Add PayrollRecord schema
- [x] Update Attendance schema status to String (full-day/half-day/absent)
- [x] Update salary calculation to include allowances and use 12% PF calculation
- [x] Implement payroll distribution route (POST /payroll/distribute)
- [x] Fix all API endpoints to match specification
- [x] Implement correct salary calculation formulas
- [x] Add month-based filtering for salary and payroll
- [x] Add tax slab calculation
- [x] Add self-view authorization for employees

## 🎯 CURRENT STATUS: ✅ COMPLETE

All core functionality has been implemented according to the interview task requirements.

## 📝 OPTIONAL ENHANCEMENTS (For Future)

- [ ] Add input validation middleware (e.g., express-validator)
- [ ] Add comprehensive error handling middleware
- [ ] Add request logging (winston/morgan)
- [ ] Add unit tests and integration tests
- [ ] Add API documentation (Swagger/OpenAPI)
- [ ] Add Redis caching for performance
- [ ] Add email notifications for payroll distribution
- [ ] Add salary slip PDF generation
- [ ] Add more detailed reporting features



// POST /attendance/mark
app.post('/attendance/mark', authenticate, authorize(['employee']), async (req, res) => {
  try {
    const { hours, date } = req.body;
    const userId = req.user.userId;

    // Determine status based on hours
    let status = 'full-day';
    if (hours < 8 && hours > 0) {
      status = 'half-day';
    } else if (hours === 0) {
      status = 'absent';
    }

    // Check if attendance already marked for this date
    const dateObj = date ? new Date(date) : new Date();
    const startOfDay = new Date(dateObj.setHours(0, 0, 0, 0));
    const endOfDay = new Date(dateObj.setHours(23, 59, 59, 999));

    const existingAttendance = await Attendense.findOne({
      userId,
      date: {
        $gte: startOfDay,
        $lte: endOfDay
      }
    });

    if (existingAttendance) {
      existingAttendance.time_hours = hours;
      existingAttendance.status = status;
      await existingAttendance.save();
      return res.status(200).json(existingAttendance);
    }

    const attendance = await Attendense.create({
      userId,
      time_hours: hours,
      date: dateObj,
      status,
    });

    res.status(201).json(attendance);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});

// ====================================== SALARY CALCULATION ROUTES =============================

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

// ====================================== PAYROLL DISTRIBUTION ROUTES =============================

// POST /payroll/distribute
app.post('/payroll/distribute', authenticate, authorize(['HR', 'admin']), async (req, res) => {
  try {
    const { month, employeeIds } = req.body;

    if (!month) {
      return res.status(400).json({ message: 'Month is required (format: YYYY-MM)' });
    }

    const [year, monthNum] = month.split('-').map(Number);

    // Get all employees or specific employees
    let employees;
    if (employeeIds && employeeIds.length > 0) {
      employees = await User.find({ 
        _id: { $in: employeeIds },
        role: 'employee'
      });
    } else {
      employees = await User.find({ role: 'employee' });
    }

    const payrollResults = [];

    for (const employee of employees) {
      try {
        // Check if payroll already distributed for this month
        const existingPayroll = await PayrollRecord.findOne({
          employeeId: employee._id,
          month: month
        });

        if (existingPayroll && existingPayroll.distributed) {
          payrollResults.push({
            employeeId: employee._id,
            employeeName: employee.name,
            status: 'already_distributed',
            payroll: existingPayroll
          });
          continue;
        }

        // Calculate salary for the month
        const salaryData = await calculateSalary(employee._id, month, year);

        // Create or update payroll record
        let payrollRecord;
        if (existingPayroll) {
          payrollRecord = existingPayroll;
        } else {
          payrollRecord = new PayrollRecord({
            employeeId: employee._id,
            month: month,
            year: year,
            monthNumber: monthNum,
            attendanceDetails: salaryData.attendanceDetails
          });
        }

        payrollRecord.grossSalary = salaryData.grossSalary;
        payrollRecord.totalSalary = salaryData.totalSalary;
        payrollRecord.taxDeduction = salaryData.taxDeduction;
        payrollRecord.pfDeduction = salaryData.pfDeduction;
        payrollRecord.otherDeductions = salaryData.otherDeductions;
        payrollRecord.netSalary = salaryData.netSalary;
        payrollRecord.fullDays = salaryData.fullDays;
        payrollRecord.halfDays = salaryData.halfDays;
        payrollRecord.distributed = true;
        payrollRecord.distributedAt = new Date();
        payrollRecord.distributedBy = req.user.userId;

        await payrollRecord.save();

        payrollResults.push({
          employeeId: employee._id,
          employeeName: employee.name,
          status: 'distributed',
          payroll: payrollRecord
        });
      } catch (error) {
        payrollResults.push({
          employeeId: employee._id,
          employeeName: employee.name,
          status: 'error',
          error: error.message
        });
      }
    }

    res.status(200).json({
      message: 'Payroll distribution completed',
      month: month,
      results: payrollResults
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});

// GET /payroll/history?month=YYYY-MM
app.get('/payroll/history', authenticate, authorizeSelfOrAdmin(), async (req, res) => {
  try {
    const { month, employeeId } = req.query;
    const userRole = req.user.role;

    let query = {};

    // If HR/Admin, can view all or filter by employeeId
    if (['HR', 'admin'].includes(userRole)) {
      if (employeeId) {
        query.employeeId = employeeId;
      }
    } else {
      // Employee can only view their own payroll
      query.employeeId = req.user.userId;
    }

    if (month) {
      query.month = month;
    }

    const payrollHistory = await PayrollRecord.find(query)
      .populate('employeeId', 'name email')
      .populate('distributedBy', 'name email')
      .sort({ month: -1, createdAt: -1 });

    res.status(200).json(payrollHistory);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.message });
  }
});