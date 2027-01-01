/**
 * Sample data for a school demo. Every name, place and phone number is invented.
 *
 * Refuses to run unless NEXT_PUBLIC_INSTITUTION_TYPE is "school" and the database name contains
 * "school", so it can't touch a college database. If the database already has users it stops,
 * unless you pass --reset, which WIPES that database first.
 *
 * Run: NEXT_PUBLIC_INSTITUTION_TYPE=school MONGODB_URI=... npm run seed:school -- [--reset]
 */
import { config } from "dotenv";
import { randomBytes } from "crypto";
import { resolve } from "path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

config({ path: resolve(process.cwd(), ".env.local") });
// This is the demo data, so it needs the demo logins.
process.env.NEXT_PUBLIC_DEMO = "1";

const URI = process.env.MONGODB_URI ?? "";
const dbName = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(URI)?.[1] ?? "";
if (process.env.NEXT_PUBLIC_INSTITUTION_TYPE !== "school" || !dbName.includes("school")) {
  console.error('Stopped: this needs NEXT_PUBLIC_INSTITUTION_TYPE=school and a database with "school" in its name.');
  process.exit(1);
}

const SUBJECTS: Record<string, string[]> = {
  "PRE-PRIMARY": ["Rhymes and Stories", "Numbers", "Alphabet", "Drawing", "Outdoor Play"],
  PRIMARY: ["Mathematics", "English", "Hindi", "Environmental Studies", "Computer Studies", "Art", "Physical Education"],
  MIDDLE: ["Mathematics", "English", "Hindi", "Science", "Social Science", "Computer Studies", "Physical Education"],
  SECONDARY: ["Mathematics", "English", "Hindi", "Science", "Social Science", "Computer Applications", "Physical Education"],
  SCIENCE: ["Physics", "Chemistry", "Mathematics", "Biology", "English", "Physical Education"],
  COMMERCE: ["Accountancy", "Business Studies", "Economics", "Mathematics", "English", "Physical Education"],
  HUMANITIES: ["History", "Political Science", "Geography", "Economics", "English", "Physical Education"],
};
const NOT_EXAMINED = ["Art", "Physical Education"];
const FIRST = ["Aarav", "Diya", "Ishaan", "Anika", "Rohan", "Tara", "Kabir", "Nisha", "Arjun", "Pooja", "Dev", "Sara", "Vikram", "Lakshmi", "Neel", "Riya", "Farhan", "Maya", "Joseph", "Zoya"];
const LAST = ["Sharma", "Pillai", "Khan", "Das", "Reddy", "Joshi", "Thomas", "Gupta", "Bose", "Patil", "Kaur", "Iyer", "Shetty"];
const TEACHER_FIRST = ["Sunita", "Rajesh", "Kavita", "Imran", "Deepa", "Anil", "Shalini", "George", "Rekha", "Manoj", "Farida"];
const PER_CLASS = 10;
const REMARKS = ["Works steadily and asks good questions.", "Good progress this term. Keep reading at home.", "Helpful in class and careful with homework.", "Capable, and should practise a little every day."];

// The same data every run.
let state = 20260401;
const random = () => {
  state = (state * 1103515245 + 12345) % 2147483648;
  return state / 2147483648;
};
const DAY = 86_400_000;
const iso = (date: Date) => date.toISOString().slice(0, 10);

async function seed() {
  // Loaded here, not at the top, so they see the settings above.
  const load = async (name: string) => (await import(`../src/models/${name}`)).default as mongoose.Model<any>;
  const { default: connectDB } = await import("../src/lib/db");
  const { DEMO_LOGINS } = await import("../src/lib/demoAccounts");
  const { DEFAULT_DEPARTMENTS, SCHOOL_STAGES } = await import("../src/shared/departments");
  const { PERIODS, PERIOD_TIMES, DAILY_ATTENDANCE } = await import("../src/lib/academics");
  const { academicStartYear, formatRollNo, rollNoToEmail } = await import("../src/lib/utils/rollNumber");
  const { termDates } = await import("../src/lib/terms");
  const { publishClass } = await import("../src/server/reportCards/service");
  const { syncDue } = await import("../src/server/fees/dues");

  await connectDB();
  const User = await load("User");
  if (await User.exists({})) {
    if (!process.argv.includes("--reset")) throw new Error(`"${dbName}" already has users. Pass --reset to wipe it and start again.`);
    await mongoose.connection.dropDatabase();
  }
  const [Student, Teacher, Parent, Subject, SectionMentor, Department, Timetable, Attendance, Marks, ReportCard] = await Promise.all(
    ["Student", "Teacher", "Parent", "Subject", "SectionMentor", "Department", "Timetable", "Attendance", "Marks", "ReportCard"].map(load)
  );
  const [DiaryEntry, Applicant, Notice, Test, BusRoute, TransportBooking, HostelRoom, FeeSettings, Forum, ForumMessage, Query, LeaveRequest] = await Promise.all(
    ["DiaryEntry", "Applicant", "Notice", "Test", "BusRoute", "TransportBooking", "HostelRoom", "FeeSettings", "Forum", "ForumMessage", "Query", "LeaveRequest"].map(load)
  );
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  const passwordOf = async (label: string) => bcrypt.hash(DEMO_LOGINS.find((login) => login.label === label)!.password, 10);
  const emailOf = (label: string) => DEMO_LOGINS.find((login) => login.label === label)!.email;
  // Everyone else gets a password nobody knows.
  const locked = await bcrypt.hash(randomBytes(24).toString("hex"), 10);
  const schoolYear = academicStartYear();
  const today = new Date(`${iso(new Date(Date.now() + 5.5 * 3_600_000))}T00:00:00Z`);

  await Department.insertMany(DEFAULT_DEPARTMENTS);
  const admin = await User.create({ name: "School Office", email: emailOf("Admin"), password: await passwordOf("Admin"), role: "admin" });

  // Classes: one section each, two for Class 5.
  const classes = SCHOOL_STAGES.flatMap((stage) =>
    stage.years.flatMap((year) => (year === 8 ? ["Section 1", "Section 2"] : ["Section 1"]).map((section) => ({ stage, branch: stage.name, year, section })))
  );

  // One teacher per subject in each stage, who teaches it to every class there.
  const teachersOf: Record<string, { user: any; teacher: any; subject: string }[]> = {};
  let staff = 0;
  for (const stage of SCHOOL_STAGES) {
    teachersOf[stage.name] = [];
    for (const subject of SUBJECTS[stage.name]) {
      const isDemo = stage.name === "PRIMARY" && subject === "Mathematics";
      const name = isDemo ? "Meera Nair" : `${TEACHER_FIRST[staff % TEACHER_FIRST.length]} ${LAST[(staff * 5 + 2) % LAST.length]}`;
      staff += 1;
      const user = await User.create({
        name,
        email: isDemo ? emailOf("Teacher") : `teacher${staff}@school.edu`,
        password: isDemo ? await passwordOf("Teacher") : locked,
        role: "teacher",
      });
      const teacher = await Teacher.create({
        userId: user._id,
        name,
        employeeId: `T${String(staff).padStart(3, "0")}`,
        department: stage.slug,
        teaching: stage.years.map((year) => ({ branch: stage.name, year, sections: classes.filter((cls) => cls.branch === stage.name && cls.year === year).map((cls) => cls.section) })),
      });
      await Subject.create({ name: subject, department: stage.slug, teacherIds: [teacher._id] });
      teachersOf[stage.name].push({ user, teacher, subject });
    }
  }
  const meera = teachersOf.PRIMARY[0];

  // Class teachers and timetables. Shifting the subjects by one for each class keeps a teacher out of two rooms at once.
  const classTeacher = new Map<object, (typeof meera)["user"]>();
  for (const stage of SCHOOL_STAGES) {
    const team = teachersOf[stage.name];
    const own = classes.filter((cls) => cls.branch === stage.name).sort((a, b) => b.year - a.year || a.section.localeCompare(b.section));
    for (const [index, cls] of own.entries()) {
      const { user } = team[index % team.length];
      classTeacher.set(cls, user);
      const key = { branch: cls.branch, year: cls.year, section: cls.section };
      await SectionMentor.create({ ...key, teacherUserId: user._id, teacherName: user.name });
      await Timetable.insertMany(
        [0, 1, 2, 3, 4].map((dayOfWeek) => ({
          branch: cls.branch,
          semester: cls.year,
          section: cls.section,
          dayOfWeek,
          slots: PERIODS.map((period) => ({ subject: team[(index + dayOfWeek + period - 1) % team.length].subject, period, time: PERIOD_TIMES[period], room: `Room ${100 + cls.year * 2 + index}` })),
        }))
      );
    }
  }

  // Students. The demo student comes first in PRIMARY so they get the roll number on the login page.
  const sequence: Record<string, number> = {};
  const people: { id: mongoose.Types.ObjectId; name: string; cls: (typeof classes)[number]; ability: number }[] = [];
  const ordered = [...classes].sort((a, b) => Number(b.year === 8 && b.section === "Section 1") - Number(a.year === 8 && a.section === "Section 1"));
  let count = 0;
  for (const cls of ordered) {
    for (let serial = 1; serial <= PER_CLASS; serial++) {
      const isDemo = cls.year === 8 && cls.section === "Section 1" && serial === 1;
      const isBrother = cls.year === 5 && serial === 1;
      const family = isDemo || isBrother ? "Menon" : LAST[(count * 7 + 3) % LAST.length];
      const name = isDemo ? "Asha Menon" : isBrother ? "Kiran Menon" : `${FIRST[count % FIRST.length]} ${family}`;
      count += 1;
      sequence[cls.branch] = (sequence[cls.branch] ?? 0) + 1;
      const rollNo = formatRollNo(cls.branch, cls.year, sequence[cls.branch]);
      if (isDemo && rollNo !== emailOf("Student")) throw new Error(`The demo student got ${rollNo}, but the login page says ${emailOf("Student")}`);
      const user = await User.create({
        name, email: rollNoToEmail(rollNo), password: isDemo ? await passwordOf("Student") : locked, role: "student",
        branch: cls.branch, year: cls.year, section: cls.section, rollNumber: serial, placedFor: schoolYear,
      });
      await Student.create({
        userId: user._id, name, rollNo, branch: cls.branch, semester: cls.year * 2 - 1, section: cls.section,
        parentDetails: { motherName: family === "Menon" ? "Leela Menon" : `Mrs ${family}`, fatherName: family === "Menon" ? "Ravi Menon" : `Mr ${family}` },
      });
      people.push({ id: user._id, name, cls, ability: isDemo ? 0.86 : isBrother ? 0.78 : 0.42 + random() * 0.52 });
    }
  }
  const asha = people[0];
  const kiran = people.find((person) => person.name === "Kiran Menon")!;
  const parent = await User.create({ name: "Leela Menon", email: emailOf("Parent"), password: await passwordOf("Parent"), role: "parent" });
  await Parent.create({ userId: parent._id, phone: "00000 00001", children: [asha.id, kiran.id] });

  // Daily register: every weekday so far this school year, except the summer break and fixed holidays.
  const HOLIDAYS = ["05-01", "08-15", "10-02", "12-25", "01-26"];
  const days: Date[] = [];
  for (let time = termDates(schoolYear, 1).from.getTime(); time < today.getTime(); time += DAY) {
    const date = new Date(time);
    const monthDay = iso(date).slice(5);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    if (!weekend && !HOLIDAYS.includes(monthDay) && !(monthDay >= "05-15" && monthDay <= "06-15")) days.push(date);
  }
  const register = people.flatMap((person, index) => {
    const absence = index % 17 === 5 ? 0.32 : 0.05;
    return days.map((date) => ({
      studentId: person.id, ...DAILY_ATTENDANCE, date, status: random() < absence ? "absent" : "present", markedBy: classTeacher.get(person.cls)!._id,
    }));
  });
  for (let start = 0; start < register.length; start += 5000) await Attendance.insertMany(register.slice(start, start + 5000));

  // Term 1 has a unit test and the half yearly; Term 2 has a unit test so far.
  const term2Started = today >= new Date(termDates(schoolYear, 2).from.getTime() + 45 * DAY);
  const exams = [
    { term: 1, examType: "Unit Test", max: 25 },
    { term: 1, examType: "Half Yearly", max: 100 },
    ...(term2Started ? [{ term: 2, examType: "Unit Test", max: 25 }] : []),
  ];
  const graded = people.filter((person) => person.cls.branch !== "PRE-PRIMARY");
  await Marks.insertMany(
    graded.flatMap((person) =>
      SUBJECTS[person.cls.branch].filter((subject) => !NOT_EXAMINED.includes(subject)).flatMap((subject) => {
        const level = person.ability + (random() - 0.5) * 0.16;
        return exams.map((exam) => ({
          studentId: person.id, subject, ...exam, academicYear: schoolYear,
          obtained: Math.max(0, Math.min(exam.max, Math.round(exam.max * (level + (random() - 0.5) * 0.08)))),
        }));
      })
    )
  );

  // Term 1 report cards are published; Term 2 is still being filled in.
  const term1Over = today >= termDates(schoolYear, 1).before;
  if (term1Over) {
    await ReportCard.insertMany(
      graded.map((person, index) => ({
        studentId: person.id, academicYear: schoolYear, term: 1, branch: person.cls.branch, year: person.cls.year, section: person.cls.section,
        remarks: REMARKS[index % REMARKS.length], status: "draft",
      }))
    );
    const actor = { userId: admin._id.toString(), role: "admin" } as Parameters<typeof publishClass>[0];
    for (const { branch, year, section } of classes.filter((cls) => cls.branch !== "PRE-PRIMARY")) {
      await publishClass(actor, { branch, year, section, academicYear: schoolYear, term: 1 });
    }
    await ReportCard.updateMany({ status: "published" }, { publishedAt: new Date(Date.UTC(schoolYear, 9, 9, 6)) });
  }

  // Diary for the last week of school days, and exams coming up.
  const HOMEWORK: Record<string, string> = {
    Mathematics: "Finish the practice sums on page 42.", English: "Read the next chapter and write five new words.", Hindi: "Learn the poem for a class recital.",
    "Environmental Studies": "Draw and label three plants near your home.", "Computer Studies": "Write down the steps to save a file.",
  };
  const recent = days.slice(-5);
  await DiaryEntry.insertMany(
    classes.filter((cls) => cls.branch === "PRIMARY").flatMap((cls) =>
      recent.map((date, index) => {
        const { user, subject } = teachersOf.PRIMARY[index % 5];
        return { branch: cls.branch, year: cls.year, section: cls.section, date: iso(date), kind: "homework", subject, body: HOMEWORK[subject], dueDate: iso(new Date(date.getTime() + 3 * DAY)), teacherUserId: user._id, teacherName: user.name };
      }).concat([{ branch: cls.branch, year: cls.year, section: cls.section, date: iso(recent[recent.length - 1]), kind: "note", subject: "", body: "Please send a labelled water bottle every day.", dueDate: undefined as unknown as string, teacherUserId: classTeacher.get(cls)!._id, teacherName: classTeacher.get(cls)!.name }])
    )
  );
  await Test.insertMany(
    ["Mathematics", "English", "Hindi"].map((subject, index) => ({
      subject, title: `${subject} unit test`, date: new Date(today.getTime() + (12 + index * 2) * DAY), branch: "PRIMARY", semester: 8, section: "Section 1",
      testType: "Unit Test", maxMarks: 25, createdBy: meera.user._id,
    }))
  );
  await Notice.insertMany([
    { title: "Parent-teacher meeting", body: "Class teachers will meet parents on the second Saturday of next month, from 9 AM to 12 noon.", audience: "both", pinned: true, createdBy: admin._id },
    { title: "Library week", body: "Students can borrow two extra books this week. Please return them within 14 days.", audience: "students", pinned: false, createdBy: admin._id },
    { title: "Staff meeting", body: "All teachers, please meet in the staff room at 2 PM on Friday.", audience: "teachers", pinned: false, createdBy: admin._id },
  ]);

  // Admissions at every stage.
  const note = (text: string) => [{ text, by: "School Office", at: new Date() }];
  const applicant = (name: string, year: number, branch: string, status: string, documents: string[], text: string, index: number) => ({
    name, dob: `${schoolYear - year - 2}-06-1${index}`, gender: index % 2 ? "Male" : "Female", branch, year, academicYear: schoolYear + 1, relation: "Mother",
    parentName: `Mrs ${name.split(" ")[1]}`, parentPhone: `00000 0010${index}`, status, documents, notes: note(text),
  });
  await Applicant.insertMany([
    applicant("Ira Kapoor", 1, "PRE-PRIMARY", "enquiry", [], "Asked about Nursery timings.", 1),
    applicant("Samar Rao", 4, "PRIMARY", "applied", ["Birth certificate"], "Form received.", 2),
    applicant("Naina Paul", 9, "MIDDLE", "documents", ["Birth certificate", "Transfer certificate", "Previous report card"], "All papers checked.", 3),
    applicant("Yusuf Ali", 12, "SECONDARY", "offered", ["Birth certificate", "Transfer certificate", "Previous report card", "Address proof"], "Offer letter sent.", 4),
    applicant("Mira Sen", 6, "PRIMARY", "declined", [], "Family moved to another city.", 5),
  ]);

  // Transport, hostel and dues.
  const nextMonth = new Date(today.getTime() + 30 * DAY);
  await FeeSettings.create({ hostelFees: { twoAc: 95000, twoNonAc: 75000, threeAc: 80000, threeNonAc: 60000 }, hostelDueDate: nextMonth, transportDueDate: nextMonth });
  const riders = [asha, kiran, ...people.slice(10, 22)];
  const routes = await BusRoute.insertMany([
    { routeNumber: "1", name: "Lakeside", annualFee: 18000, capacity: 40, bookedSeats: riders.length, stops: [{ name: "Lake Gate", pickupTime: "06:55" }, { name: "Garden Road", pickupTime: "07:10" }, { name: "School", pickupTime: "07:45" }] },
    { routeNumber: "2", name: "Hill View", annualFee: 21000, capacity: 40, stops: [{ name: "Hill Top", pickupTime: "06:45" }, { name: "Old Mill", pickupTime: "07:05" }, { name: "School", pickupTime: "07:45" }] },
  ]);
  for (const rider of riders) {
    await TransportBooking.create({ userId: rider.id, routeId: routes[0]._id, stopName: "Garden Road", fee: 18000 });
    await syncDue(rider.id.toString(), "transport", 18000, "Transport fee, Route 1 Lakeside");
  }
  await HostelRoom.insertMany(
    [{ block: "A", gender: "boys" }, { block: "B", gender: "girls" }].flatMap((block) =>
      [101, 102, 103, 104, 105, 106].map((room, index) => ({ ...block, roomNumber: String(room), sharing: index % 2 ? 3 : 2, ac: index > 3 }))
    )
  );

  // A little conversation.
  const forum = await Forum.create({ name: "Science Fair", createdByUserId: meera.user._id, createdByName: meera.user.name });
  await ForumMessage.insertMany([
    { forumId: forum._id, senderUserId: meera.user._id, senderName: meera.user.name, senderRole: "teacher", text: "Share your project ideas here by Friday." },
    { forumId: forum._id, senderUserId: asha.id, senderName: asha.name, senderRole: "student", text: "I want to make a water filter from sand and stones." },
  ]);
  await Query.create({ fromUserId: asha.id, fromName: asha.name, fromRole: "student", toRole: "teacher", toUserId: meera.user._id, toName: meera.user.name, subject: "Fractions homework", message: "Could you explain question 4 again, please?" });
  const colleague = teachersOf.PRIMARY[1];
  await LeaveRequest.create({ teacherId: colleague.teacher._id, userId: colleague.user._id, teacherName: colleague.user.name, department: "primary", fromDate: new Date(today.getTime() + 7 * DAY), toDate: new Date(today.getTime() + 8 * DAY), reason: "Family function" });

  console.log(`Filled "${dbName}": ${classes.length} classes, ${people.length} students, ${staff} teachers, ${register.length} attendance records.`);
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await mongoose.disconnect();
  process.exit(1);
});
