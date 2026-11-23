// "1 student", "3 students": a count with the right plural (wording review item 3)
export const formatCount = (count, singular, plural = `${singular}s`) => `${count} ${Number(count) === 1 ? singular : plural}`;
