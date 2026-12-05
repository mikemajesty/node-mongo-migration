import { dirname, relative, sep } from 'path'

function findClosingBracket(source: string, openIndex: number): number {
  let depth = 0
  let quote: "'" | '"' | '`' | null = null
  let lineComment = false
  let blockComment = false

  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index]
    const next = source[index + 1]

    if (lineComment) {
      if (char === '\n') lineComment = false
      continue
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false
        index += 1
      }
      continue
    }
    if (quote) {
      if (char === '\\') {
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '/' && next === '/') {
      lineComment = true
      index += 1
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      index += 1
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      continue
    }
    if (char === '[') depth += 1
    if (char === ']') {
      depth -= 1
      if (depth === 0) return index
    }
  }

  throw new Error('Could not find the closing bracket for the migrations array')
}

function addArrayEntry(source: string, className: string): string {
  const declarations = [...source.matchAll(/\bmigrations\s*:\s*\[/g)]
  if (declarations.length !== 1) {
    throw new Error('Expected exactly one migrations: [...] array in the CLI file')
  }

  const declaration = declarations[0]
  const openIndex = declaration.index! + declaration[0].lastIndexOf('[')
  const closeIndex = findClosingBracket(source, openIndex)
  const body = source.slice(openIndex + 1, closeIndex)
  const instance = `new ${className}()`

  if (new RegExp(`\\bnew\\s+${className}\\s*\\(`).test(body)) {
    throw new Error(`Migration class ${className} is already in the CLI migrations array`)
  }

  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  if (body.trim() === '') {
    if (!/[\r\n]/.test(body)) {
      return `${source.slice(0, openIndex + 1)}${instance}${source.slice(closeIndex)}`
    }

    const propertyIndent = source.slice(source.lastIndexOf('\n', openIndex) + 1, openIndex)
      .match(/^[ \t]*/)?.[0] ?? ''
    const indentationUnit = source.includes('\t') ? '\t' : '  '
    return `${source.slice(0, openIndex + 1)}${newline}${propertyIndent}${indentationUnit}${instance},${newline}${propertyIndent}${source.slice(closeIndex)}`
  }

  if (/^[ \t]*\r?\n/.test(body)) {
    const propertyIndent = source.slice(source.lastIndexOf('\n', openIndex) + 1, openIndex)
      .match(/^[ \t]*/)?.[0] ?? ''
    const indentationUnit = source.includes('\t') ? '\t' : '  '
    const itemIndent = body.match(/(?:^|\r?\n)([ \t]+)(?=\S)/)?.[1]
      ?? `${propertyIndent}${indentationUnit}`
    return `${source.slice(0, openIndex + 1)}${newline}${itemIndent}${instance},${source.slice(openIndex + 1)}`
  }

  return `${source.slice(0, openIndex + 1)}${instance}, ${body}${source.slice(closeIndex)}`
}

function migrationImportPath(cliPath: string, migrationPath: string): string {
  const relativePath = relative(dirname(cliPath), migrationPath)
    .split(sep)
    .join('/')
    .replace(/\.(?:[cm]?ts)$/i, '')
  const normalizedPath = relativePath.startsWith('.') ? relativePath : `./${relativePath}`
  return normalizedPath.replace(/'/g, "\\'")
}

export function addMigrationToCliSource(
  source: string,
  cliPath: string,
  migrationPath: string,
  className: string
): string {
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const importPath = migrationImportPath(cliPath, migrationPath)
  const importDeclaration = `import { ${className} } from '${importPath}'`
  const duplicateImport = new RegExp(`\\bimport\\s*\\{[^}]*\\b${className}\\b[^}]*\\}\\s*from\\b`, 's')

  if (duplicateImport.test(source)) {
    throw new Error(`Migration class ${className} is already imported by the CLI`)
  }

  let updatedSource = addArrayEntry(source, className)
  const callIndex = updatedSource.indexOf('runMongoMigrationCLI(')
  if (callIndex === -1) {
    throw new Error('Could not find runMongoMigrationCLI(...) in the CLI file')
  }

  const importLines = [...updatedSource.slice(0, callIndex).matchAll(/^[ \t]*import\b[^\r\n]*$/gm)]
  const lastImport = importLines[importLines.length - 1]
  const formattedImport = `${importDeclaration}${importLines.some((line) => /;\s*$/.test(line[0])) ? ';' : ''}`

  if (lastImport) {
    const insertIndex = lastImport.index! + lastImport[0].length
    updatedSource = `${updatedSource.slice(0, insertIndex)}${newline}${formattedImport}${updatedSource.slice(insertIndex)}`
  } else {
    const insertIndex = updatedSource.lastIndexOf('\n', callIndex) + 1
    updatedSource = `${updatedSource.slice(0, insertIndex)}${formattedImport}${newline}${updatedSource.slice(insertIndex)}`
  }

  return updatedSource
}
