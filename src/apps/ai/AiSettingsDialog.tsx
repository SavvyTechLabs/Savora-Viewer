/**
 * AI settings dialog (copied from Savora 1.x App.tsx).
 */
import React, { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import FormControl from '@mui/material/FormControl';
import FormLabel from '@mui/material/FormLabel';
import RadioGroup from '@mui/material/RadioGroup';
import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { saveApiConfig, loadApiConfig, clearApiConfig, getAvailableModels, getDefaultModel, type AIProvider, type ApiConfig } from '../../core/utils/apiKeys';
import { testGeminiConnection } from './gemini';
import { testOpenAIConnection } from './openai';
import { appBus } from '../../core/appBus';

const AiSettingsDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const isSettingsOpen = open;
  const [settingsProvider, setSettingsProvider] = useState<AIProvider>('disabled');
  const [settingsApiKey, setSettingsApiKey] = useState('');
  const [settingsModel, setSettingsModel] = useState('');
  const [showSettingsApiKey, setShowSettingsApiKey] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<'success' | 'error' | null>(null);

  useEffect(() => {
    if (!open) return;
    // Load current config
    const config = loadApiConfig();
    if (config) {
      setSettingsProvider(config.provider);
      setSettingsApiKey(config.apiKey);
      setSettingsModel(config.model || getDefaultModel(config.provider));
    } else {
      setSettingsProvider('disabled');
      setSettingsApiKey('');
      setSettingsModel('');
    }
    setConnectionTestResult(null);
    }, [open]);

  const handleSettingsClose = useCallback(() => {
    onClose();
    setShowSettingsApiKey(false);
    setConnectionTestResult(null);
  }, [onClose]);

  const handleSettingsSave = useCallback(() => {
    if (settingsProvider === 'disabled') {
      clearApiConfig();
    } else {
      const config: ApiConfig = {
        provider: settingsProvider,
        apiKey: settingsApiKey,
        model: settingsModel || getDefaultModel(settingsProvider)
      };
      saveApiConfig(config);
    }
    appBus.aiConfigVersion += 1;
    appBus.emit();
    handleSettingsClose();
  }, [settingsProvider, settingsApiKey, settingsModel, handleSettingsClose]);

  const handleProviderChange = useCallback((provider: AIProvider) => {
    setSettingsProvider(provider);
    setSettingsModel(getDefaultModel(provider));
    setConnectionTestResult(null);
  }, []);

  const handleTestConnection = useCallback(async () => {
    if (!settingsApiKey || settingsProvider === 'disabled') return;
    
    setIsTestingConnection(true);
    setConnectionTestResult(null);
    
    try {
      let success = false;
      const model = settingsModel || getDefaultModel(settingsProvider);
      
      if (settingsProvider === 'gemini') {
        success = await testGeminiConnection(settingsApiKey, model);
      } else if (settingsProvider === 'openai') {
        success = await testOpenAIConnection(settingsApiKey, model);
      }
      
      setConnectionTestResult(success ? 'success' : 'error');
    } catch {
      setConnectionTestResult('error');
    } finally {
      setIsTestingConnection(false);
    }
  }, [settingsProvider, settingsApiKey, settingsModel]);

  return (
    <Dialog open={isSettingsOpen} onClose={handleSettingsClose} fullWidth maxWidth="sm">
      <DialogTitle>Settings</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, py: 1 }}>
          <FormControl component="fieldset">
            <FormLabel component="legend" sx={{ mb: 1 }}>AI Provider</FormLabel>
            <RadioGroup
              value={settingsProvider}
              onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
            >
              <FormControlLabel 
                value="gemini" 
                control={<Radio />} 
                label="Google Gemini" 
              />
              <FormControlLabel 
                value="openai" 
                control={<Radio />} 
                label="OpenAI (ChatGPT)" 
              />
              <FormControlLabel 
                value="disabled" 
                control={<Radio />} 
                label="Disabled (No AI)" 
              />
            </RadioGroup>
          </FormControl>

          {settingsProvider !== 'disabled' && (
            <>
              <TextField
                label="API Key"
                type={showSettingsApiKey ? 'text' : 'password'}
                value={settingsApiKey}
                onChange={(e) => setSettingsApiKey(e.target.value)}
                fullWidth
                placeholder={`Enter your ${settingsProvider === 'gemini' ? 'Google Gemini' : 'OpenAI'} API key`}
                InputProps={{
                  endAdornment: (
                    <IconButton
                      onClick={() => setShowSettingsApiKey(!showSettingsApiKey)}
                      edge="end"
                      size="small"
                    >
                      {showSettingsApiKey ? <VisibilityOffIcon /> : <VisibilityIcon />}
                    </IconButton>
                  )
                }}
                helperText={
                  settingsProvider === 'gemini' 
                    ? 'Get your API key from: https://makersuite.google.com/app/apikey'
                    : 'Get your API key from: https://platform.openai.com/api-keys'
                }
              />

              <TextField
                select
                label="Model"
                value={settingsModel}
                onChange={(e) => setSettingsModel(e.target.value)}
                fullWidth
                SelectProps={{
                  native: true,
                }}
                helperText="Select the AI model to use"
              >
                {getAvailableModels(settingsProvider).map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </TextField>

              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Button
                  variant="outlined"
                  onClick={handleTestConnection}
                  disabled={!settingsApiKey || isTestingConnection}
                  size="small"
                >
                  {isTestingConnection ? 'Testing...' : 'Test Connection'}
                </Button>
                {connectionTestResult === 'success' && (
                  <Typography variant="body2" color="success.main" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    ✓ Connection successful
                  </Typography>
                )}
                {connectionTestResult === 'error' && (
                  <Typography variant="body2" color="error.main" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    ✗ Connection failed
                  </Typography>
                )}
              </Box>

              <Alert severity="info" variant="outlined">
                <Typography variant="body2">
                  <strong>Security Note:</strong> Your API key is stored locally in your browser's localStorage and never sent to our servers. 
                  All AI requests are made directly from your browser to {settingsProvider === 'gemini' ? 'Google' : 'OpenAI'}.
                </Typography>
              </Alert>
            </>
          )}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleSettingsClose}>Cancel</Button>
        <Button 
          onClick={handleSettingsSave} 
          variant="contained" 
          color="primary"
          disabled={settingsProvider !== 'disabled' && !settingsApiKey}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AiSettingsDialog;
