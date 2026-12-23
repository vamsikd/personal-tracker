using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using PersonalTracker.Auth.Abstractions;
using PersonalTracker.Core.Primitives;

namespace PersonalTracker.Core.Web;

[ApiController]
public abstract class ApiControllerBase : ControllerBase
{
    private const string ProblemJsonContentType = "application/problem+json";

    protected CallerContext CurrentCaller => User.ToCallerContext();

    protected IActionResult ToActionResult(Result result) =>
        result.IsSuccess
            ? NoContent()
            : ToProblemResult(result.Error);

    protected IActionResult ToActionResult<TValue>(Result<TValue> result) =>
        result.IsSuccess
            ? Ok(result.Value)
            : ToProblemResult(result.Error);

    private ObjectResult ToProblemResult(Error error)
    {
        if (error.Type == ErrorType.Validation)
        {
            var errors = error.ValidationErrors is { Count: > 0 }
                ? error.ValidationErrors.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal)
                : new Dictionary<string, string[]>(StringComparer.Ordinal);

            var validationProblem = new ValidationProblemDetails(errors)
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Bad Request",
                Detail = error.Message,
            };
            validationProblem.Extensions["code"] = error.Code;

            return new ObjectResult(validationProblem)
            {
                StatusCode = StatusCodes.Status400BadRequest,
                ContentTypes = { ProblemJsonContentType },
            };
        }

        var (statusCode, title) = error.Type switch
        {
            ErrorType.Unauthorized => (StatusCodes.Status401Unauthorized, "Unauthorized"),
            ErrorType.Forbidden => (StatusCodes.Status403Forbidden, "Forbidden"),
            ErrorType.NotFound => (StatusCodes.Status404NotFound, "Not Found"),
            ErrorType.Conflict => (StatusCodes.Status409Conflict, "Conflict"),
            _ => (StatusCodes.Status500InternalServerError, "Internal Server Error"),
        };

        var problem = new ProblemDetails
        {
            Status = statusCode,
            Title = title,
            Detail = error.Message,
        };
        problem.Extensions["code"] = error.Code;

        return new ObjectResult(problem)
        {
            StatusCode = statusCode,
            ContentTypes = { ProblemJsonContentType },
        };
    }
}
