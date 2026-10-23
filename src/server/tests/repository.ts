import Test from "@/models/Test";

/** Tests/assignments this user created that are due today or later. */
export function countUpcomingTestsBy(userId: string, today: Date) {
  return Test.countDocuments({ createdBy: userId, date: { $gte: today } });
}
