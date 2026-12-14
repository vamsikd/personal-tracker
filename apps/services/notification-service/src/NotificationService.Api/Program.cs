using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using NotificationService.Api.Endpoints;
using NotificationService.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

var port = builder.Configuration["PORT"];
if (!string.IsNullOrWhiteSpace(port) && int.TryParse(port, out var portNumber))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{portNumber}");
}

builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
});

builder.Services.AddNotificationServiceInfrastructure();

var app = builder.Build();

app.UseExceptionHandler();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/healthz", () => TypedResults.Ok(new HealthResponse("ok")))
    .AllowAnonymous();

var apiV1 = app.MapGroup("/api/v1");

apiV1.MapGet("/me", (ClaimsPrincipal user) =>
{
    var uid = user.FindFirst("sub")?.Value
        ?? user.FindFirst("user_id")?.Value
        ?? string.Empty;

    return TypedResults.Ok(new CurrentUserResponse(uid));
});

app.MapNotificationEndpoints();

app.Run();

public sealed record HealthResponse(string Status);

public sealed record CurrentUserResponse(string Uid);

public partial class Program;
