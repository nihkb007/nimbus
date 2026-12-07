// Nimbus REST resource: GET /v1/insights (Imaging > Insights). Nimbus Admin, checked in IntuneImagingInsights.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('insightsGet', request, response);
})(request, response);
