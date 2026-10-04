import AppError from '../utils/app-error.js';

// Validates request parts against zod schemas and stores the parsed values on
// req.validated. Express 5 makes req.query read-only, so never write back to it.
//
//   router.post('/', validate({ body: createTermSchema }), createTerm);
//   // controller: const { name } = req.validated.body;
export default function validate(schemas) {
  return (req, res, next) => {
    const validated = {};
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;

      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ location: part, path: issue.path.join('.'), message: issue.message });
        }
      }
    }

    if (details.length > 0) {
      throw new AppError(400, 'Some of the submitted information is invalid.', {
        code: 'VALIDATION_ERROR',
        details,
      });
    }

    req.validated = validated;
    next();
  };
}
