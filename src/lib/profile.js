// Shared by the saved-session avatar and the Account form's live preview.
export function getInitials(firstName, lastName, email) {
  const firstLetter = (value) => typeof value === 'string' ? value.trim().charAt(0) : ''
  return (firstLetter(firstName) + firstLetter(lastName) || firstLetter(email) || 'U').toUpperCase()
}
