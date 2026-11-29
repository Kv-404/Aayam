/** Where a saved faculty sign-in should open. Null means the public home page. Every teacher reads every sheet. */
export function scopeForSavedFaculty(input: {
  token: string;
  role: string;
  faculty: string;
}): { faculty: string; all: true } | null {
  if (!input.token || input.role !== "faculty" || !input.faculty.trim()) return null;
  return { all: true, faculty: input.faculty };
}
