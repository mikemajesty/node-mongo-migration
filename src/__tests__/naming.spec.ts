import { describe, expect, it } from '@jest/globals'
import { DEFAULT_MIGRATION_NAMING, formatMigrationName } from '../naming.js'

describe('formatMigrationName', () => {
  it('uses kebab-case filenames and PascalCase classes by default', () => {
    expect(formatMigrationName('AddUserIndex', DEFAULT_MIGRATION_NAMING.file)).toBe('add-user-index')
    expect(formatMigrationName('AddUserIndex', DEFAULT_MIGRATION_NAMING.class)).toBe('AddUserIndex')
  })

  it.each([
    ['kebab-case', 'add-user-index'],
    ['snake_case', 'add_user_index'],
    ['camelCase', 'addUserIndex'],
    ['PascalCase', 'AddUserIndex']
  ] as const)('formats %s correctly', (format, expected) => {
    expect(formatMigrationName('AddUserIndex', format)).toBe(expected)
  })

  it('splits acronyms at word boundaries', () => {
    expect(formatMigrationName('CreateHTTPServer', 'snake_case')).toBe('create_http_server')
  })
})
