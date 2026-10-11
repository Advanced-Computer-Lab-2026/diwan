// Checks part of the request (the body by default, or the query string) against a Joi schema.
// Replies 400 with every problem if it doesn't match.
export const validate = (schema, source = 'body') => (req, res, next) => {
  const { error, value } = schema.validate(req[source], { abortEarly: false, stripUnknown: true });
  if (error) {
    return res.status(400).json({
      message: 'Invalid request',
      errors: error.details.map((detail) => detail.message),
    });
  }
  // Express 5 doesn't allow replacing req.query, so the cleaned values also go on req.validated
  if (source === 'body') req.body = value;
  req.validated = value;
  next();
};