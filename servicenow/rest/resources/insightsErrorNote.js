// Nimbus REST resource: POST /v1/admin/errors/{key}/notes (Insights, Errors: a note or Mark Fixed). Nimbus Admin, checked in IntuneImagingInsights.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('insightsErrorNote', request, response);
})(request, response);
