// Nimbus REST resource: GET /v1/admin/errors (Insights, Errors). Nimbus Technician, checked in IntuneImagingInsights.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('insightsErrors', request, response);
})(request, response);
