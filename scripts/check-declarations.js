import path from "node:path";
import { isIdentifier, isVariableStatement } from "typescript/unstable/ast";
import { API, ModifierFlags, SymbolFlags } from "typescript/unstable/sync";

const root = path.resolve(import.meta.dirname, "..").replaceAll("\\", "/");
const sourceDirectory = `${root}/src/`;
const config = `${root}/tsconfig.json`;
const jsConfig = `${root}/tsconfig.runtime.json`;
let errors = 0;

// Hide adjacent declarations so re-exports resolve to the JavaScript implementation.
const runtime = new API({
  fs: {
    fileExists(file) {
      if (file === jsConfig) return true;
      if (file.startsWith(sourceDirectory) && file.endsWith(".d.ts"))
        return false;
    },
    readFile(file) {
      if (file === jsConfig)
        return JSON.stringify({
          extends: "./tsconfig.json",
          compilerOptions: { allowJs: true },
          include: ["src/**/*.js"],
        });
    },
  },
});
const types = new API();

function report(file, message) {
  console.error(`${path.relative(sourceDirectory, file)}: ${message}`);
  errors++;
}

// TypeScript flattens "export type *" into the module's properties. Only
// follow ordinary star exports, keeping the checker's alias and shadow rules.
function valueNames(file, checker, module) {
  const names = new Set();
  if (!module) return names;
  const values = new Set(
    checker.getPropertiesOfType(checker.getTypeOfSymbol(module)),
  );
  const modules = new Set([module]);
  for (const current of modules) {
    for (const symbol of current.getExports().values()) {
      if (symbol.flags & SymbolFlags.ExportStar) {
        for (const handle of symbol.declarations) {
          const declaration = handle.resolve();
          const specifier = declaration.moduleSpecifier;
          const target = checker.getSymbolAtLocation(specifier);
          if (!target)
            report(
              declaration.getSourceFile().fileName,
              `Cannot resolve export * from "${specifier.text}".`,
            );
          else if (!declaration.isTypeOnly) modules.add(target);
        }
        continue;
      }
      if (!values.has(symbol)) continue;
      if (
        symbol.flags & SymbolFlags.Alias &&
        checker.isUnknownSymbol(checker.getAliasedSymbol(symbol))
      ) {
        report(file, `Cannot resolve export ${symbol.name}.`);
        continue;
      }
      names.add(symbol.name);
    }
  }
  return names;
}

function checkExplicitExports(source, checker, exported) {
  for (const statement of source.statements) {
    if (statement.modifierFlags & ModifierFlags.Export) continue;
    const names = isVariableStatement(statement)
      ? statement.declarationList.declarations.map(
          (declaration) => declaration.name,
        )
      : [statement.name];
    for (const name of names) {
      if (!name || !isIdentifier(name)) continue;
      if (exported.has(checker.getSymbolAtLocation(name))) {
        report(
          source.fileName,
          `${name.text} is implicitly exported; preserve the private declaration with export {}.`,
        );
      }
    }
  }
}

function collect(api, file, declarations) {
  const project = api.updateSnapshot({ openProjects: [file] }).getProject(file);
  const { checker, program } = project;
  const files = new Map();
  for (const name of project.rootFiles) {
    const source = program.getSourceFile(name);
    const module = checker.getSymbolAtLocation(source);
    if (declarations && module)
      checkExplicitExports(
        source,
        checker,
        new Set(module.getExports().values()),
      );
    files.set(name, valueNames(name, checker, module));
  }
  return files;
}

try {
  const declarations = collect(types, config, true);
  const javascript = collect(runtime, jsConfig, false);
  for (const [file, values] of declarations) {
    if (values.size && !javascript.has(file.replace(/\.d\.ts$/, ".js")))
      report(file, "Value exports have no JavaScript implementation.");
  }

  for (const [file, values] of javascript) {
    const declarationFile = file.replace(/\.js$/, ".d.ts");
    const declared = declarations.get(declarationFile);
    if (!declared) {
      report(file, "Missing adjacent declaration file.");
      continue;
    }
    for (const name of values) {
      if (!declared.has(name))
        report(declarationFile, `Missing runtime export ${name}.`);
    }
    for (const name of declared) {
      if (!values.has(name))
        report(
          declarationFile,
          `Declared value ${name} has no JavaScript export.`,
        );
    }
  }

  if (errors > 0) process.exitCode = 1;
  else
    console.log(
      `Checked explicit declaration exports and runtime value exports in ${declarations.size} declaration files.`,
    );
} finally {
  types.close();
  runtime.close();
}
