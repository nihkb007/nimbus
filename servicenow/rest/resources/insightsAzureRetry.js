// Nimbus REST resource: POST /v1/insights/azure-boot/retry (Insights Azure Boot retry). Nimbus Admin, checked in IntuneImagingInsights.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('insightsAzureRetry', request, response);
})(request, response);
