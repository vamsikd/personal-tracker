using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using PersonalTracker.Auth.Abstractions;
using PersonalTracker.Core.Primitives;
using PersonalTracker.Core.Web;
using Xunit;

namespace PersonalTracker.Core.Tests;

public sealed class ApiControllerBaseTests
{
    private sealed class TestController : ApiControllerBase
    {
        public CallerContext GetCaller() => CurrentCaller;

        public IActionResult CallUnit(Result result) => ToActionResult(result);

        public IActionResult CallGeneric<T>(Result<T> result) => ToActionResult(result);
    }

    [Fact]
    public void ToActionResult_ReturnsNoContentForUnitSuccess()
    {
        var controller = new TestController();

        var actionResult = controller.CallUnit(Result.Success());

        Assert.IsType<NoContentResult>(actionResult);
    }

    [Fact]
    public void ToActionResult_ReturnsOkForGenericSuccess()
    {
        var controller = new TestController();

        var actionResult = controller.CallGeneric(Result.Success("payload"));

        var ok = Assert.IsType<OkObjectResult>(actionResult);
        Assert.Equal("payload", ok.Value);
    }

    [Fact]
    public void ToActionResult_MapsValidationErrorToBadRequestProblemDetails()
    {
        var controller = new TestController();
        var error = Error.Validation("moduleKey", "moduleKey is required.", "invalid_module");

        var actionResult = controller.CallGeneric(Result.Failure<string>(error));

        var objectResult = Assert.IsType<ObjectResult>(actionResult);
        Assert.Equal(StatusCodes.Status400BadRequest, objectResult.StatusCode);
        Assert.Contains("application/problem+json", objectResult.ContentTypes);

        var details = Assert.IsType<ValidationProblemDetails>(objectResult.Value);
        Assert.Equal("invalid_module", details.Extensions["code"]);
        Assert.Equal(["moduleKey is required."], details.Errors["moduleKey"]);
    }

    [Theory]
    [InlineData(ErrorType.Unauthorized, StatusCodes.Status401Unauthorized, "Unauthorized")]
    [InlineData(ErrorType.Forbidden, StatusCodes.Status403Forbidden, "Forbidden")]
    [InlineData(ErrorType.NotFound, StatusCodes.Status404NotFound, "Not Found")]
    [InlineData(ErrorType.Conflict, StatusCodes.Status409Conflict, "Conflict")]
    [InlineData(ErrorType.Failure, StatusCodes.Status500InternalServerError, "Internal Server Error")]
    public void ToActionResult_MapsErrorTypesToRfc7807StatusCodes(
        ErrorType errorType,
        int expectedStatus,
        string expectedTitle)
    {
        var controller = new TestController();
        var error = new Error("sample_code", "Sample detail.", errorType);

        var actionResult = controller.CallUnit(Result.Failure(error));

        var objectResult = Assert.IsType<ObjectResult>(actionResult);
        Assert.Equal(expectedStatus, objectResult.StatusCode);
        Assert.Contains("application/problem+json", objectResult.ContentTypes);

        var details = Assert.IsType<ProblemDetails>(objectResult.Value);
        Assert.Equal(expectedStatus, details.Status);
        Assert.Equal(expectedTitle, details.Title);
        Assert.Equal("Sample detail.", details.Detail);
        Assert.Equal("sample_code", details.Extensions["code"]);
    }

    [Fact]
    public void ClaimsPrincipalExtensions_ExtractsSubAndEmailVerified()
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim("sub", "uid-sub"),
            new Claim("user_id", "uid-fallback"),
            new Claim("email_verified", "true"),
        ]));

        var caller = principal.ToCallerContext();

        Assert.Equal("uid-sub", caller.Uid);
        Assert.True(caller.EmailVerified);
    }

    [Fact]
    public void ClaimsPrincipalExtensions_FallsBackToUserIdWhenSubMissing()
    {
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim("user_id", "uid-fallback"),
            new Claim("email_verified", "false"),
        ]));

        var controller = new TestController
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = principal },
            },
        };

        var caller = controller.GetCaller();

        Assert.Equal("uid-fallback", caller.Uid);
        Assert.False(caller.EmailVerified);
    }
}
