import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import HomePage from './pages/HomePage';
import ProductsPage, { ProductPage } from './pages/ProductsPage';
import GiftsPage from './pages/GiftsPage';
import { AffiliatesPage, AffiliateStorePage } from './pages/AffiliatesPage';
import { ArticlesPage, ArticlePage } from './pages/ArticlesPage';
import PanelPage from './pages/painel/PanelPage';
import { I18nProvider } from './lib/i18n';
import { MarketProvider } from './lib/market';

export default function App() {
  return (
    <I18nProvider>
      <MarketProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/produtos" element={<ProductsPage />} />
              <Route path="/produto/:id" element={<ProductPage />} />
              <Route path="/presentes" element={<GiftsPage />} />
              <Route path="/afiliadas" element={<AffiliatesPage />} />
              <Route path="/afiliadas/:id" element={<AffiliateStorePage />} />
              <Route path="/artigos" element={<ArticlesPage />} />
              <Route path="/artigos/:id" element={<ArticlePage />} />
            </Route>

            <Route path="/painel" element={<PanelPage />} />
            <Route path="/admin" element={<Navigate to="/painel" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </MarketProvider>
    </I18nProvider>
  );
}