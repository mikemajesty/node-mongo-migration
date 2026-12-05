export type MigrationFileNameCase = 'kebab-case' | 'snake_case' | 'camelCase' | 'PascalCase'
export type MigrationClassNameCase = 'PascalCase' | 'camelCase' | 'snake_case'

export type MigrationNamingOptions = {
  file?: MigrationFileNameCase
  class?: MigrationClassNameCase
}

export const DEFAULT_MIGRATION_NAMING: Required<MigrationNamingOptions> = {
  file: 'kebab-case',
  class: 'PascalCase'
}

function splitWords(name: string): string[] {
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

export function formatMigrationName(
  name: string,
  format: MigrationFileNameCase | MigrationClassNameCase
): string {
  const words = splitWords(name)
  if (words.length === 0) {
    throw new Error('Migration name must contain at least one letter or number')
  }

  switch (format) {
    case 'kebab-case':
      return words.map((word) => word.toLowerCase()).join('-')
    case 'snake_case':
      return words.map((word) => word.toLowerCase()).join('_')
    case 'camelCase':
      return words.map((word, index) => index === 0 ? word.toLowerCase() : capitalize(word)).join('')
    case 'PascalCase':
      return words.map(capitalize).join('')
    default:
      throw new Error(`Unsupported migration naming format: ${format}`)
  }
}
